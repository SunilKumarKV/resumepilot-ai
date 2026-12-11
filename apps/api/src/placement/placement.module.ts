import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { CampusJobsController } from "./campus-jobs.controller.js";
import { PlacementController } from "./placement.controller.js";
import { SharingController } from "./sharing.controller.js";

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [PlacementController, CampusJobsController, SharingController],
})
export class PlacementModule {}
