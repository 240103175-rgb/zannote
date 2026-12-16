/** All interface texts, [ru, kk, en] per key (#323). Split by area; merged here. */
import { account } from "./messages/account";
import { auth } from "./messages/auth";
import { common } from "./messages/common";
import { dashboard } from "./messages/dashboard";
import { errors } from "./messages/errors";
import { landing } from "./messages/landing";
import { library } from "./messages/library";
import { studio } from "./messages/studio";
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
} as const satisfies Record<string, Entry>;
