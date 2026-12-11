import { PaginationMetaDto } from '../dtos/pagination-meta.dto.js';

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMetaDto;
}
