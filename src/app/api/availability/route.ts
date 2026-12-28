import { NextResponse } from "next/server";
import {
  AvailabilityError,
  availabilityQuerySchema,
  fetchAvailability,
} from "@/lib/availability";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = availabilityQuerySchema.safeParse({
    slug: url.searchParams.get("slug") ?? "",
    service: url.searchParams.get("service") ?? "",
    addons: url.searchParams.get("addons") ?? "",
    staff: url.searchParams.get("staff") ?? "",
    from: url.searchParams.get("from") ?? "",
    to: url.searchParams.get("to") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the request and try again." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const availability = await fetchAvailability(parsed.data);
    return NextResponse.json(availability, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof AvailabilityError) {
      const status =
        error.code === "TENANT_UNAVAILABLE" ? 404 : error.code === "INTERNAL" ? 500 : 400;
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL", message: "Availability could not be loaded." },
      { status: 500, headers: NO_STORE },
    );
  }
}
