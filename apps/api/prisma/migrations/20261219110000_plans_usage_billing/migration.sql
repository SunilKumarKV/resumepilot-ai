-- CreateEnum
CREATE TYPE "BillingProvider" AS ENUM ('stripe', 'razorpay', 'fake');

-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('month', 'year');

-- CreateTable
CREATE TABLE "ai_allowances" (
    "user_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai_allowances_pkey" PRIMARY KEY ("user_id","month")
);

-- CreateTable
CREATE TABLE "billing_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "BillingProvider" NOT NULL,
    "interval" "BillingInterval" NOT NULL,
    "price_id" VARCHAR(120) NOT NULL,
    "state" VARCHAR(30) NOT NULL DEFAULT 'pending',
    "slot" BOOLEAN,
    "external_id" VARCHAR(120),
    "checkout_id" VARCHAR(120),
    "checkout_url" VARCHAR(1000),
    "observed_at" TIMESTAMP(3),
    "currency" CHAR(3) NOT NULL,
    "amount" INTEGER NOT NULL,
    "paid_through" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_payments" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "reference" VARCHAR(120) NOT NULL,
    "state" VARCHAR(20) NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "invoice_url" VARCHAR(1000),
    "occurred_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_events" (
    "fixture" JSONB,
    "provider" "BillingProvider" NOT NULL,
    "reference" VARCHAR(160) NOT NULL,
    "external_id" VARCHAR(120),
    "checkout_id" VARCHAR(120),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "category" VARCHAR(40),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_events_pkey" PRIMARY KEY ("provider","reference")
);

-- CreateIndex
CREATE INDEX "billing_subscriptions_created_at_id_idx" ON "billing_subscriptions"("created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_subscriptions_user_id_slot_key" ON "billing_subscriptions"("user_id", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "billing_subscriptions_provider_external_id_key" ON "billing_subscriptions"("provider", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_subscriptions_provider_checkout_id_key" ON "billing_subscriptions"("provider", "checkout_id");

-- CreateIndex
CREATE INDEX "billing_payments_subscription_id_occurred_at_idx" ON "billing_payments"("subscription_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "billing_payments_subscription_id_reference_key" ON "billing_payments"("subscription_id", "reference");

-- CreateIndex
CREATE INDEX "billing_events_finished_at_available_at_idx" ON "billing_events"("finished_at", "available_at");

-- AddForeignKey
ALTER TABLE "ai_allowances" ADD CONSTRAINT "ai_allowances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_payments" ADD CONSTRAINT "billing_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "billing_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
