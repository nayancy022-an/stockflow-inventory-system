# StockFlow upgrade notes

## Included in this package

- Orders table now has a **View details** action.
- Order details show order number, status, timestamp, type, creator, supplier/customer, item quantities, unit prices and line totals.
- Admin and Manager users can cancel orders in `PENDING` or `CONFIRMED` status after a confirmation prompt.
- Cancellation calls the existing authenticated backend status endpoint. Inventory reversal remains inside the existing Prisma transaction:
  - cancelling a Sale restores the sold quantity;
  - cancelling a Purchase removes the received quantity only if that quantity is still available;
  - if purchased stock has already been consumed, the backend rejects cancellation rather than making stock negative.
- Existing cream/forest-green styling and Sale/Purchase creation flow are preserved.

## Verification performed for this archive

- Parsed all 45 project TypeScript/TSX source files with the installed TypeScript transpiler: no syntax diagnostics.
- Reviewed the existing order status transition and stock reversal implementation.
- Confirmed the frontend detail request maps to the existing `GET /api/v1/orders/:id` route and cancellation maps to `PATCH /api/v1/orders/:id/status`.
- A full frontend build and backend Vitest run could not be completed in this packaging environment because dependency installation from the npm registry timed out; the partial install did not provide the required compiler/test binaries. Run the commands below on the development machine after `npm install`.

## Local verification commands (PowerShell)

Backend:
```powershell
cd server
npm install
npm run prisma:generate
npm run build
npm test
```

Frontend (new terminal):
```powershell
cd client
npm install
npm run build
```

## Important deployment notes

- The archive intentionally excludes `.env` files, `node_modules`, build output and `.git` history.
- Copy `.env.example` to `.env` locally and fill in your own values. Never commit or share `.env`.
- Existing Render/Vercel/Neon production settings are not changed by this source-code update. After you choose to publish this update, push the updated source to the connected Git repository so the hosting providers can build it.
- Do not run schema migrations against the live database for this frontend-only update; no database schema change is required.
