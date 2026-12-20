CREATE TABLE "billing_invoices" (
  "id" UUID NOT NULL,
  "payment_id" UUID NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "period_start" TIMESTAMP(3),
  "period_end" TIMESTAMP(3) NOT NULL,
  "issued_at" TIMESTAMP(3) NOT NULL,
  "sandbox" BOOLEAN NOT NULL,
  CONSTRAINT "billing_invoices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "billing_invoices_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "billing_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "billing_invoices_payment_id_key" ON "billing_invoices"("payment_id");
CREATE INDEX "billing_invoices_issued_at_id_idx" ON "billing_invoices"("issued_at", "id");
