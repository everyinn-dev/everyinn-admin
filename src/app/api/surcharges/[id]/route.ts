import { getCurrentStaff } from "@/lib/auth";
import { bookingCore } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";
import { coreSurchargeBody } from "@/lib/surchargeFields";
import {
  toLegacySurchargeRule,
  type CoreSurchargeRuleEnvelope,
} from "@/lib/coreMappers";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const staff = await getCurrentStaff();
    if (!staff) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as any;
    const coreBody = coreSurchargeBody(body, true);

    const coreRes = await bookingCore.patch<CoreSurchargeRuleEnvelope>(
      `/internal/v1/surcharge-rules/${id}`,
      {
        staff,
        body: coreBody,
      }
    );

    if (!coreRes.data?.surchargeRule) {
      throw new Error("Không nhận được dữ liệu quy tắc phụ thu từ Booking Core.");
    }

    return Response.json({
      success: true,
      surchargeRule: toLegacySurchargeRule(coreRes.data.surchargeRule),
    });
  } catch (error: any) {
    return toHttpError(error);
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const staff = await getCurrentStaff();
    if (!staff) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    await bookingCore.post<CoreSurchargeRuleEnvelope>(
      `/internal/v1/surcharge-rules/${id}/archive`,
      {
        staff,
        body: {},
      }
    );

    return Response.json({
      success: true,
      message: "Đã lưu trữ (xóa) quy tắc phụ thu thành công.",
    });
  } catch (error: any) {
    return toHttpError(error);
  }
}
