/** All interface texts, [ru, kk, en] per key (#323). Split by area; merged here. */
import { account } from "./messages/account";
import { auth } from "./messages/auth";
import { common } from "./messages/common";
import { dashboard } from "./messages/dashboard";
import { errors } from "./messages/errors";
import { landing } from "./messages/landing";
import { library } from "./messages/library";
import { studio } from "./messages/studio";
import { studio2 } from "./messages/studio2";
import { review3 } from "./messages/review3";
import { review4 } from "./messages/review4";
import { workspace } from "./messages/workspace";

export type Entry = readonly [ru: string, kk: string, en: string];

export const MESSAGES = {
  ...common,
  ...errors,
  ...auth,
  ...landing,
  ...dashboard,
  ...account,
  ...library,
  ...workspace,
  ...studio,
  ...studio2,
  ...review3,
  ...review4,
} as const satisfies Record<string, Entry>;
