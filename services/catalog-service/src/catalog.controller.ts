import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { CatalogService } from './catalog.service';

interface ConfirmHoldRequest {
  user_id?: string;
  userId?: string;
  sku_id?: string;
  skuId?: string;
}

interface ConfirmHoldResponse {
  success: boolean;
}

interface ReleaseHoldRequest {
  user_id?: string;
  userId?: string;
  sku_id?: string;
  skuId?: string;
}

interface ReleaseHoldResponse {
  success: boolean;
}

@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @GrpcMethod('CatalogService', 'ConfirmHold')
  async confirmHold(data: ConfirmHoldRequest): Promise<ConfirmHoldResponse> {
    const userId = data.userId || data.user_id || '';
    const skuId = data.skuId || data.sku_id || '';
    console.log(`[Catalog gRPC] ConfirmHold: User=${userId}, SKU=${skuId}`);
    const success = await this.catalogService.confirmInventoryHold(userId, skuId);
    return { success };
  }

  @GrpcMethod('CatalogService', 'ReleaseHold')
  async releaseHold(data: ReleaseHoldRequest): Promise<ReleaseHoldResponse> {
    const userId = data.userId || data.user_id || '';
    const skuId = data.skuId || data.sku_id || '';
    console.log(`[Catalog gRPC] ReleaseHold: User=${userId}, SKU=${skuId}`);
    const success = await this.catalogService.releaseInventoryHold(userId, skuId);
    return { success };
  }
}
