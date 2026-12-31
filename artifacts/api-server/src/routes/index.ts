import capacity from "./capacity";
// PATH IN YOUR REPO: artifacts/api-server/src/routes/index.ts
//
// Mounts all API routes.

import { Router } from "express";
import healthRouter from "./health";
import countRouter from "./count";
import newsletterRouter from "./newsletter";
import adminLoginRouter from "./admin-login";
import adminSubsRouter from "./admin-subs";
import adminFeaturedRouter from "./admin-featured";
import adminSettingsRouter from "./admin-settings";
import siteRouter from "./site";
import settingsRouter from "./settings";
import homePicksRouter from "./home-picks";
import featuredPublicRouter from "./featured-public";
import submitRouter from "./submit";
import membersRouter from "./members";
import trackRouter from "./track";
import uploadRouter from "./upload";

import printRouter from "./print";

const router = Router();

router.use(healthRouter);
router.use(capacity);
router.use(countRouter);
router.use(newsletterRouter);
router.use(adminLoginRouter);
router.use(adminSubsRouter);
router.use(adminFeaturedRouter);
router.use(adminSettingsRouter);
router.use(settingsRouter);
router.use(siteRouter);
router.use(featuredPublicRouter);
router.use(homePicksRouter);
router.use(submitRouter);
router.use(membersRouter);
router.use(trackRouter);
router.use(uploadRouter);
router.use(printRouter);

export default router;
