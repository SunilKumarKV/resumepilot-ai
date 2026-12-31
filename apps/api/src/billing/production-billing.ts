import type { Prisma } from "../generated/prisma/client.js";

export function productionBillingVisibility(production: boolean): Pick<Prisma.BillingSubscriptionWhereInput, "AND"> {
  if (!production) return {};
  return { AND: [
    { provider: { not: "fake" } },
    // An invoice is the persisted billing mode marker. Preserve subscriptions
    // without one and those with evidence of a real paid period.
    { NOT: {
      AND: [
        { payments: { some: { invoice: { is: { sandbox: true } } } } },
        { payments: { none: { invoice: { is: { sandbox: false } } } } },
      ],
    } },
  ] };
}
