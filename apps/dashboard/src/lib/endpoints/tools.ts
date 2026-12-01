// src/lib/endpoints/tools.ts
import { http } from "../api";
import type {
  ToolListResponse,
  ToolResponse,
  CreateToolDto,
  UpdateToolDto,
} from "@bakery/shared-schemas";

export type ListQuery = { page?: number; pageSize?: number; q?: string | undefined };

export const toolsApi = {
  list: (params: ListQuery, signal?: AbortSignal) =>
    http
      .get<ToolListResponse>("/tools", signal ? { params, signal } : { params })
      .then((r) => r.data),
  create: (body: CreateToolDto) => http.post<ToolResponse>("/tools", body).then((r) => r.data.data),
  get: (id: string) => http.get<ToolResponse>(`/tools/${id}`).then((r) => r.data.data),
  update: (id: string, body: UpdateToolDto) =>
    http.patch<ToolResponse>(`/tools/${id}`, body).then((r) => r.data.data),
  remove: (id: string) => http.delete(`/tools/${id}`).then(() => undefined), // 204
};

