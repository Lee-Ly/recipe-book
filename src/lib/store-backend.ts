import type { Recipe } from "./types";

export interface PushRow {
  endpoint: string;
  timerId: string;
  /** The phone's Web Push subscription (endpoint and keys) */
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
  label: string;
  /** When the timer rings, ms since 1970 */
  endsAt: number;
}

/** Where recipes, settings and photos physically live. `store.ts` picks one: Supabase when configured, local files otherwise. */
export interface Backend {
  listRecipes(): Promise<Partial<Recipe>[]>;
  getRecipe(id: string): Promise<Partial<Recipe> | null>;
  getRecipeByToken(token: string): Promise<Partial<Recipe> | null>;
  saveRecipe(recipe: Recipe): Promise<void>;
  /** Removes the recipe only; its photo is removed separately. */
  deleteRecipe(id: string): Promise<void>;
  /** Small JSON settings by key: "taxonomy" (categories and tags), "access" (friends' password). */
  readSetting<T>(key: string): Promise<T | null>;
  writeSetting(key: string, value: unknown): Promise<void>;
  /** Timers waiting to ring as a phone notification. One per phone (endpoint) and timer. */
  upsertPush(row: PushRow): Promise<void>;
  deletePush(endpoint: string, timerId: string): Promise<void>;
  /** Removes and returns the timers whose time has come (removing = claiming, so one is never sent twice). */
  takeDuePush(nowMs: number): Promise<PushRow[]>;
  putImage(name: string, data: Buffer, contentType: string): Promise<void>;
  deleteImage(name: string): Promise<void>;
  getImage(name: string): Promise<Buffer | null>;
}
