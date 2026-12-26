import { db } from "@workspace/db";
import { settings } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { accepting } from "./publication";

export const closedMessage = { error: "Submissions are closed." };
export async function callOpen() {
  const [row] = await db
    .select({ deadline: settings.deadline, hiddenPages: settings.hiddenPages })
    .from(settings)
    .where(eq(settings.id, "main"));
  return accepting(row);
}
