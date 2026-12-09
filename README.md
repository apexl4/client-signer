# ApexL4 // Non-Custodial Browser Execution Signer

Auditable client-side wallet connection, EIP-712 session key authorization, and direct Hyperliquid L1 order routing module powering **[apexl4.trade](https://apexl4.trade)**.

## Security & Custody Guarantees

1. **Zero Smart-Contract / ERC-20 Approvals:** ApexL4 never requests `approve()`, `permit()`, or any on-chain token transfer transactions.
2. **Browser-Isolated L1 Agent Keys (`ApproveAgent`):** When 1-click execution is armed, a fresh ephemeral keypair is generated locally via `viem/accounts` (`generatePrivateKey()`) and stored exclusively in your browser `localStorage` (`apexl4_agent_pk_v1_<address>`). The private key is never transmitted to `apexl4.trade` servers.
3. **Zero Withdrawal Capability by Protocol Design:** Under Hyperliquid L1 consensus rules, an authorized `ApproveAgent` sub-key can only submit and cancel orders. It is cryptographically rejected by L1 validators for `withdraw3`, `usdSend`, or `spotSend`.
4. **Direct Browser-to-L1 Order Routing:** All `/info` and `/exchange` requests are sent directly from the user's browser to `https://api.hyperliquid.xyz` using `@nktkas/hyperliquid` and `viem`.
5. **Transparent Protocol Builder Fee (`ApproveBuilderFee`):** Builder fee authorization is explicitly capped in cleartext via EIP-712 typed data at `0.05%` (`5.0 bps`, builder `0x2336f2c972B41e12a76C2044d1B49C1f8d225117`) and settled natively by Hyperliquid L1.

## How to Verify Live in Browser DevTools

1. Open `https://apexl4.trade` and open Browser DevTools (**Network** tab).
2. Filter by `Fetch/XHR`:
   - `apexl4.trade/api/public/feed` is a strictly **GET-only** public L4 telemetry stream (zero wallet credentials or POST payloads sent to ApexL4).
   - Balance reads, EIP-712 agent approvals, and IOC orders go directly via **POST** to `https://api.hyperliquid.xyz`.
3. Inspect **Application -> Local Storage -> `https://apexl4.trade`** after arming 1-click mode to view or delete your local `apexl4_agent_pk_v1_*` session key at any time, or revoke it on-chain via the official Hyperliquid API/UI.

## Core Dependencies

- [`@nktkas/hyperliquid`](https://github.com/nktkas/hyperliquid) - TypeScript SDK for Hyperliquid L1 `/info` & `/exchange` endpoints
- [`viem`](https://viem.sh) - EVM provider transport, EIP-712 signing, and local key generation
