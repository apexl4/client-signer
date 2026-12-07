import { ExchangeClient, HttpTransport } from '@nktkas/hyperliquid';
import { formatPrice, formatSize } from '@nktkas/hyperliquid/utils';
import { createWalletClient, custom } from 'viem';
import { arbitrum } from 'viem/chains';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

export const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';

export interface BuilderConfig {
  builderAddress: string;
  builderFeeTenthsBp: number; // 50 = 5 bps (0.05%)
  builderFeePctStr: `${string}%`;
}

export interface AssetSpec {
  index: number;
  szDecimals: number;
  maxLeverage: number;
  markPx: number;
}

export const agentStorageKey = (userAddress: string): string =>
  'apexl4_agent_pk_v1_' + userAddress.toLowerCase();

export async function hlInfoPost<T = any>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch(HL_INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Hyperliquid API HTTP ' + res.status);
  return (await res.json()) as T;
}

export async function ensureArbitrumForEip712(ethereum: any): Promise<void> {
  const currentChain = String(await ethereum.request({ method: 'eth_chainId' })).toLowerCase();
  if (currentChain === '0xa4b1') return;
  await ethereum.request({
    method: 'wallet_switchEthereumChain',
    params: [{ chainId: '0xa4b1' }],
  });
}

/**
 * Step 1: Read-only EVM account connection (zero permissions, zero signatures).
 */
export async function connectReadOnlyWallet(ethereum: any): Promise<string> {
  const accounts: string[] = await ethereum.request({ method: 'eth_requestAccounts' });
  if (!accounts || !accounts[0]) throw new Error('No EVM account selected');
  return accounts[0].toLowerCase();
}

/**
 * Step 2: Generates an ephemeral agent key inside the browser and requests
 * Hyperliquid L1 EIP-712 ApproveAgent (+ optional ApproveBuilderFee).
 * Private key never leaves window.localStorage.
 */
export async function armLocalOneClickSession(params: {
  ethereum: any;
  userAddress: `0x${string}`;
  builder: BuilderConfig;
  approvedBuilderTenthsBp: number;
  agentAlreadyValid: boolean;
}): Promise<`0x${string}`> {
  const { ethereum, userAddress, builder, approvedBuilderTenthsBp, agentAlreadyValid } = params;
  await ensureArbitrumForEip712(ethereum);

  const walletClient = createWalletClient({
    account: userAddress,
    chain: arbitrum,
    transport: custom(ethereum),
  });

  const userExchange = new ExchangeClient({
    transport: new HttpTransport(),
    wallet: walletClient as any,
  });

  if (builder.builderAddress && approvedBuilderTenthsBp < builder.builderFeeTenthsBp) {
    await userExchange.approveBuilderFee({
      builder: builder.builderAddress as `0x${string}`,
      maxFeeRate: builder.builderFeePctStr,
    });
  }

  if (!agentAlreadyValid) {
    const freshAgentPk = generatePrivateKey();
    const freshAgentAccount = privateKeyToAccount(freshAgentPk);
    await userExchange.approveAgent({
      agentAddress: freshAgentAccount.address,
      agentName: 'ApexL4',
    });
    localStorage.setItem(agentStorageKey(userAddress), freshAgentPk);
    return freshAgentPk;
  }

  return localStorage.getItem(agentStorageKey(userAddress)) as `0x${string}`;
}

/**
 * Step 3: Routes a 0.35% slippage-guarded IOC order directly from the user's
 * browser to https://api.hyperliquid.xyz using the local session key.
 */
export async function executeSlippageGuardedIoc(params: {
  agentPrivateKey: `0x${string}`;
  coin: string;
  side: 'LONG' | 'SHORT';
  notionalUsd: number;
  spec: AssetSpec;
  builder: BuilderConfig;
  approvedBuilderTenthsBp: number;
}) {
  const { agentPrivateKey, coin, side, notionalUsd, spec, builder, approvedBuilderTenthsBp } = params;
  const l2 = await hlInfoPost({ type: 'l2Book', coin });
  const bestBid = Number(l2?.levels?.[0]?.[0]?.px || spec.markPx);
  const bestAsk = Number(l2?.levels?.[1]?.[0]?.px || spec.markPx);

  const isBuy = side === 'LONG';
  const guardedPx = isBuy ? bestAsk * 1.0035 : bestBid * 0.9965;
  const pxStr = formatPrice(String(guardedPx), spec.szDecimals);
  const szStr = formatSize(String(notionalUsd / Number(pxStr)), spec.szDecimals);

  if (!(Number(szStr) > 0) || Number(szStr) * Number(pxStr) < 11) {
    throw new Error('Order notional below $11 Hyperliquid L1 minimum');
  }

  const agentExchange = new ExchangeClient({
    transport: new HttpTransport(),
    wallet: privateKeyToAccount(agentPrivateKey),
  });

  const orderReq: any = {
    orders: [
      {
        a: spec.index,
        b: isBuy,
        p: pxStr,
        s: szStr,
        r: false,
        t: { limit: { tif: 'Ioc' } },
      },
    ],
    grouping: 'na',
  };

  if (builder.builderAddress && approvedBuilderTenthsBp > 0) {
    orderReq.builder = {
      b: builder.builderAddress as `0x${string}`,
      f: Math.min(builder.builderFeeTenthsBp, approvedBuilderTenthsBp),
    };
  }

  return await agentExchange.order(orderReq);
}
