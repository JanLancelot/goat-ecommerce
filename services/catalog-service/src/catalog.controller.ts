import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { CatalogService } from './catalog.service';

interface ConfirmHoldRequest {
  user_id: string;
  sku_id: string;
}

interface ConfirmHoldResponse {
  success: boolean;
}

interface ReleaseHoldRequest {
  user_id: string;
  sku_id: string;
}

interface ReleaseHoldResponse {
  success: boolean;
}

@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @GrpcMethod('CatalogService', 'ConfirmHold')
  async confirmHold(data: ConfirmHoldRequest): Promise<ConfirmHoldResponse> {
    console.log(`[Catalog gRPC] ConfirmHold: User=${data.user_id}, SKU=${data.sku_id}`);
    const success = await this.catalogService.confirmInventoryHold(data.user_id, data.sku_id);
    return { success };
  }

  @GrpcMethod('CatalogService', 'ReleaseHold')
  async releaseHold(data: ReleaseHoldRequest): Promise<ReleaseHoldResponse> {
    console.log(`[Catalog gRPC] ReleaseHold: User=${data.user_id}, SKU=${data.sku_id}`);
    const success = await this.catalogService.releaseInventoryHold(data.user_id, data.sku_id);
    return { success };
  }
}
