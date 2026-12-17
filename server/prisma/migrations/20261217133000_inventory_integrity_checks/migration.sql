BEGIN;

ALTER TABLE "products"
    ADD CONSTRAINT "products_quantity_in_stock_nonnegative"
        CHECK ("quantity_in_stock" >= 0) NOT VALID,
    ADD CONSTRAINT "products_reorder_level_nonnegative"
        CHECK ("reorder_level" >= 0) NOT VALID,
    ADD CONSTRAINT "products_unit_price_nonnegative"
        CHECK ("unit_price" >= 0) NOT VALID,
    ADD CONSTRAINT "products_cost_price_nonnegative"
        CHECK ("cost_price" >= 0) NOT VALID;

ALTER TABLE "orders"
    ADD CONSTRAINT "orders_total_amount_nonnegative"
        CHECK ("total_amount" >= 0) NOT VALID;

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_quantity_positive"
        CHECK ("quantity" > 0) NOT VALID,
    ADD CONSTRAINT "order_items_unit_price_nonnegative"
        CHECK ("unit_price" >= 0) NOT VALID,
    ADD CONSTRAINT "order_items_line_total_nonnegative"
        CHECK ("line_total" >= 0) NOT VALID,
    ADD CONSTRAINT "order_items_line_total_matches_quantity"
        CHECK ("line_total" = "unit_price" * "quantity") NOT VALID;

ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_change_qty_nonzero"
        CHECK ("change_qty" <> 0) NOT VALID,
    ADD CONSTRAINT "stock_movements_reason_direction"
        CHECK (
            ("reason" = 'SALE' AND "change_qty" < 0)
            OR ("reason" = 'PURCHASE' AND "change_qty" > 0)
            OR ("reason" = 'RETURN' AND "change_qty" > 0)
            OR ("reason" = 'ADJUSTMENT')
        ) NOT VALID;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "products"
        WHERE "quantity_in_stock" < 0
           OR "reorder_level" < 0
           OR "unit_price" < 0
           OR "cost_price" < 0
    ) THEN
        RAISE EXCEPTION 'Inventory integrity migration aborted: products contain negative quantities or prices';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "orders"
        WHERE "total_amount" < 0
    ) THEN
        RAISE EXCEPTION 'Inventory integrity migration aborted: orders contain negative totals';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "order_items"
        WHERE "quantity" <= 0
           OR "unit_price" < 0
           OR "line_total" < 0
           OR "line_total" <> "unit_price" * "quantity"
    ) THEN
        RAISE EXCEPTION 'Inventory integrity migration aborted: order items contain invalid quantities or monetary values';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "stock_movements"
        WHERE "change_qty" = 0
           OR ("reason" = 'SALE' AND "change_qty" >= 0)
           OR ("reason" IN ('PURCHASE', 'RETURN') AND "change_qty" <= 0)
    ) THEN
        RAISE EXCEPTION 'Inventory integrity migration aborted: stock movements contain invalid quantity directions';
    END IF;
END $$;

ALTER TABLE "products"
    VALIDATE CONSTRAINT "products_quantity_in_stock_nonnegative",
    VALIDATE CONSTRAINT "products_reorder_level_nonnegative",
    VALIDATE CONSTRAINT "products_unit_price_nonnegative",
    VALIDATE CONSTRAINT "products_cost_price_nonnegative";

ALTER TABLE "orders"
    VALIDATE CONSTRAINT "orders_total_amount_nonnegative";

ALTER TABLE "order_items"
    VALIDATE CONSTRAINT "order_items_quantity_positive",
    VALIDATE CONSTRAINT "order_items_unit_price_nonnegative",
    VALIDATE CONSTRAINT "order_items_line_total_nonnegative",
    VALIDATE CONSTRAINT "order_items_line_total_matches_quantity";

ALTER TABLE "stock_movements"
    VALIDATE CONSTRAINT "stock_movements_change_qty_nonzero",
    VALIDATE CONSTRAINT "stock_movements_reason_direction";

COMMIT;
