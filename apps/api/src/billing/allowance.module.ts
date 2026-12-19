import { Module } from "@nestjs/common";
import { EnvironmentModule } from "../config/environment.js";
import { DatabaseModule } from "../database/database.module.js";
import { Allowance } from "./allowance.js";

@Module({ imports: [DatabaseModule, EnvironmentModule], providers: [Allowance], exports: [Allowance] })
export class AllowanceModule {}
