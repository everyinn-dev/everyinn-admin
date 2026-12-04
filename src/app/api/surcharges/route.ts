import { getCurrentStaff } from "@/lib/auth";
import { bookingCore } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";
import { coreSurchargeBody } from "@/lib/surchargeFields";
import {
  toLegacySurchargeRule,
  type CoreSurchargeRuleDto,
  type CoreSurchargeRuleEnvelope,
} from "@/lib/coreMappers";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const staff = await getCurrentStaff();
    if (!staff) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const coreRes = await bookingCore.get<{ surchargeRules: CoreSurchargeRuleDto[] }>(
      "/internal/v1/surcharge-rules",
      { staff }
    );

    const surchargeRules = (coreRes.data?.surchargeRules || []).map(toLegacySurchargeRule);
    return Response.json({ surchargeRules });
  } catch (error: any) {
    return toHttpError(error);
  }
}

export async function POST(req: Request) {
  try {
    const staff = await getCurrentStaff();
    if (!staff) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as any;
    const coreBody = coreSurchargeBody(body, false);

    const coreRes = await bookingCore.post<CoreSurchargeRuleEnvelope>(
      "/internal/v1/surcharge-rules",
      {
        staff,
        body: coreBody,
      }
    );

    if (!coreRes.data?.surchargeRule) {
      throw new Error("Không nhận được dữ liệu quy tắc phụ thu từ Booking Core.");
    }

    return Response.json(
      { success: true, surchargeRule: toLegacySurchargeRule(coreRes.data.surchargeRule) },
      { status: 201 }
    );
  } catch (error: any) {
    return toHttpError(error);
  }
}
