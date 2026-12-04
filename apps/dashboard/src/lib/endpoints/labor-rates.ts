import { http } from "../api";
import type {
  LaborRateListResponse,
  LaborRateResponse,
  CreateLaborRateDto,
  UpdateLaborRateDto,
} from "@bakery/shared-schemas";

export type LaborRateListQuery = { page?: number; pageSize?: number };

export const laborRatesApi = {
  list: (params: LaborRateListQuery = {}, signal?: AbortSignal) =>
    http
      .get<LaborRateListResponse>("/labor-rates", signal ? { params, signal } : { params })
      .then((r) => r.data),
  get: (id: string) => http.get<LaborRateResponse>(`/labor-rates/${id}`).then((r) => r.data.data),
  create: (body: CreateLaborRateDto) =>
    http.post<LaborRateResponse>("/labor-rates", body).then((r) => r.data.data),
  update: (id: string, body: UpdateLaborRateDto) =>
    http.patch<LaborRateResponse>(`/labor-rates/${id}`, body).then((r) => r.data.data),
  remove: (id: string) => http.delete(`/labor-rates/${id}`).then(() => undefined),
};