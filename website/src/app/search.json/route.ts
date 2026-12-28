import { searchIndex } from "@/lib/docs";

export const dynamic = "force-static";
export const GET = async () => Response.json(await searchIndex());
