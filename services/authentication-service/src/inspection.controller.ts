import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { InspectionService } from './inspection.service';

interface CreateInspectionRequest {
  orderId: string;
  itemId: string;
}

interface CreateInspectionResponse {
  inspectionId: string;
  status: string;
  checklist: string[];
}

interface GetInspectionRequest {
  orderId: string;
}

interface GetInspectionResponse {
  inspectionId: string;
  orderId: string;
  itemId: string;
  status: string;
  checklist: string[];
  photoUrl: string;
  decision: string;
}

@Controller()
export class InspectionController {
  constructor(private readonly inspectionService: InspectionService) {}

  @GrpcMethod('AuthenticationService', 'CreateInspection')
  async createInspection(data: CreateInspectionRequest): Promise<CreateInspectionResponse> {
    console.log('[Authentication Service] gRPC CreateInspection called:', data);
    const ins = await this.inspectionService.create(data.orderId, data.itemId);
    return {
      inspectionId: ins.id,
      status: ins.status,
      checklist: ins.checklist || [],
    };
  }

  @GrpcMethod('AuthenticationService', 'GetInspection')
  async getInspection(data: GetInspectionRequest): Promise<GetInspectionResponse> {
    console.log('[Authentication Service] gRPC GetInspection called:', data);
    const ins = await this.inspectionService.findOne(data.orderId);
    if (!ins) {
      throw new Error(`Inspection for order ${data.orderId} not found`);
    }
    return {
      inspectionId: ins.id,
      orderId: ins.orderId,
      itemId: ins.itemId,
      status: ins.status,
      checklist: ins.checklist || [],
      photoUrl: ins.photoUrl || '',
      decision: ins.decision || '',
    };
  }
}
