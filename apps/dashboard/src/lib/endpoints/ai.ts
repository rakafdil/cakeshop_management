import { http } from "../api";
import type { EstimatePriceInput, EstimatePriceResponse, EstimatePriceData } from "@bakery/shared-schemas";

export const aiApi = {
  estimatePrice: (body: EstimatePriceInput) =>
    http.post<EstimatePriceResponse>("/ai/estimate-price", body).then((r) => r.data.data as EstimatePriceData),
};
