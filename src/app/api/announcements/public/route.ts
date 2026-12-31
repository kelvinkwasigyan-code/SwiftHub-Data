import { NextResponse } from "next/server";
import { getAdminSetting } from "@/lib/adminDb";

export const dynamic = "force-dynamic";

interface AnnouncementItem {
  id: string;
  target: "ALL" | "STOREFRONT" | "AGENT";
  message: string;
  active: boolean;
  createdAt: string;
}

export async function GET() {
  try {
    const ann = await getAdminSetting<AnnouncementItem>("announcement");
    if (!ann || !ann.active || (ann.target !== "ALL" && ann.target !== "STOREFRONT")) {
      return NextResponse.json({ announcement: null });
    }
    return NextResponse.json({ announcement: ann });
  } catch {
    return NextResponse.json({ announcement: null });
  }
}