import { HttpException, InternalServerErrorException } from "@nestjs/common";

/** Prisma errors can include query arguments. Keep account writes out of those logs. */
export async function privateAccountWrite<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new InternalServerErrorException("The account request could not be completed. Try again.");
  }
}
