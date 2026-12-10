import { HttpException, HttpStatus, Injectable } from "@nestjs/common";

const windowMs = 60_000;

@Injectable()
export class AttemptLimit {
  private windowEnds = 0;
  private totalAttempts = 0;
  private readonly accounts = new Map<string, number>();

  consume(action: "register" | "login", email: string): void {
    const now = Date.now();
    if (now >= this.windowEnds) {
      this.windowEnds = now + windowMs;
      this.totalAttempts = 0;
      this.accounts.clear();
    }

    const key = `${action}:${email}`;
    const attempts = this.accounts.get(key) ?? 0;
    if (this.totalAttempts >= 60 || attempts >= 5) {
      throw new HttpException("Too many attempts. Try again in a minute.", HttpStatus.TOO_MANY_REQUESTS);
    }

    this.accounts.set(key, attempts + 1);
    this.totalAttempts++;
  }
}
