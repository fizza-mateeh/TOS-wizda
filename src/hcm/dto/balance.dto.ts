export interface HcmBalance {
  employeeId: string;
  available: number;
  used: number;
  asOf: string;
}

export interface HcmDeductRequest {
  employeeId: string;
  days: number;
  requestId: string;
}

export interface HcmDeductResponse {
  employeeId: string;
  available: number;
  deducted: number;
  requestId: string;
}

export interface HcmBatchPage {
  balances: HcmBalance[];
  cursor: string | null;
}
