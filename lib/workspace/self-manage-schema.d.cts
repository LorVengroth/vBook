import type { SelfManageData, ProblemTreeEnvelope } from "@/types/workspace";
export function isDate(value: unknown): value is string;
export function isSelfManage(value: unknown): value is SelfManageData;
export function isProblemTreeEnvelope(
  value: unknown,
): value is ProblemTreeEnvelope;
