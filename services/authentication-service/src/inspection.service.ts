import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InspectionEntity } from './inspection.entity';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { join } from 'path';

@Injectable()
export class InspectionService implements OnModuleInit {
  private orderClient: any;

  constructor(
    @InjectRepository(InspectionEntity)
    private readonly inspectionRepository: Repository<InspectionEntity>,
  ) {}

  onModuleInit() {
    const orderProtoPath = join(__dirname, '../../../shared/proto/order.proto');
    const orderPkgDef = protoLoader.loadSync(orderProtoPath, {
      keepCase: false,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    });
    const orderProto = grpc.loadPackageDefinition(orderPkgDef) as any;
    const orderAddr = process.env.ORDER_SERVICE_ADDR || 'localhost:50051';
    this.orderClient = new orderProto.order.OrderService(
      orderAddr,
      grpc.credentials.createInsecure(),
    );
    console.log(`[Authentication Service] Connected to Order Service gRPC at ${orderAddr}`);
  }

  async findOne(orderId: string): Promise<InspectionEntity | null> {
    return this.inspectionRepository.findOneBy({ orderId });
  }

  async findAll(): Promise<InspectionEntity[]> {
    return this.inspectionRepository.find({
      order: { createdAt: 'DESC' }
    });
  }

  async create(orderId: string, itemId: string): Promise<InspectionEntity> {
    const existing = await this.findOne(orderId);
    if (existing) return existing;

    const id = `ins_${orderId}`;
    const defaultChecklist = [
      'Stitch density and pattern check',
      'RFID and scan tagging check',
      'Logo sizing and fonts verification',
      'Packaging and accessory check',
    ];
    const inspection = this.inspectionRepository.create({
      id,
      orderId,
      itemId,
      status: 'PENDING',
      checklist: defaultChecklist,
    });
    return this.inspectionRepository.save(inspection);
  }

  async submit(
    orderId: string,
    decision: 'PASS' | 'FAIL',
    checklist: string[],
    photoUrl: string,
  ): Promise<InspectionEntity> {
    const inspection = await this.findOne(orderId);
    if (!inspection) {
      throw new Error(`Inspection not found for order ${orderId}`);
    }

    inspection.decision = decision;
    inspection.status = decision === 'PASS' ? 'PASSED' : 'FAILED';
    inspection.checklist = checklist;
    inspection.photoUrl = photoUrl;

    const saved = await this.inspectionRepository.save(inspection);
    console.log(`[Authentication Service] Inspection submitted for order ${orderId}: decision=${decision}`);

    // Call Order Service over gRPC to signal the decision
    this.orderClient.SignalOrderInspected(
      { orderId, decision },
      (err: any, res: any) => {
        if (err) {
          console.error(`[Authentication Service] Failed to call gRPC SignalOrderInspected:`, err.message);
        } else {
          console.log(`[Authentication Service] Successfully called gRPC SignalOrderInspected: success=${res?.success}`);
        }
      },
    );

    return saved;
  }
}
