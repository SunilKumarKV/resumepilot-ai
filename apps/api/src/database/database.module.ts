import { Inject, Injectable, Module, OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { API_ENVIRONMENT, EnvironmentModule } from "../config/environment.js";
import type { Environment } from "../config/environment.js";
import { PrismaClient } from "../generated/prisma/client.js";

@Injectable()
export class DatabaseService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(API_ENVIRONMENT) environment: Environment) {
    super({
      adapter: new PrismaPg({
        connectionString: environment.DATABASE_URL,
        connectionTimeoutMillis: 2000,
        query_timeout: 2000,
      }),
    });
  }

  async checkReadiness(): Promise<void> {
    await this.databaseProbe.findFirst({ select: { id: true } });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

@Module({
  imports: [EnvironmentModule],
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
