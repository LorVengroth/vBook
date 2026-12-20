import type { SelfManageData } from "@/types/workspace";
export function isDate(value: unknown): value is string;
export function isSelfManage(value: unknown): value is SelfManageData;
