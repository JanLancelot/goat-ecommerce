import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

@Controller()
export class AppController {
  @MessagePattern('cdc.public.orders')
  handleOrderCDC(@Payload() message: any) {
    console.log('Received CDC message from Kafka topic cdc.public.orders!');
    
    // Extract the Debezium CDC payload structure
    const payload = message?.payload || message;
    
    if (!payload) {
      console.log('Empty CDC payload received', message);
      return;
    }

    const op = payload.op; // 'c' (create), 'u' (update), 'd' (delete)
    const after = payload.after; // new state of the row

    if (after) {
      console.log(`[Notification Engine] CDC Event: Operation='${op}', OrderId='${after.order_id}', Status='${after.status}'`);
      
      // Simulate sending notifications
      if (after.status === 'PAID') {
        console.log(`✉️ [SMS/Email] Sent Order Confirmation to User ${after.user_id} for Order ${after.order_id} ($${after.price})`);
      } else if (after.status === 'FAILED') {
        console.log(`⚠️ [SMS/Email] Sent Payment Failure Alert to User ${after.user_id} for Order ${after.order_id}`);
      }
    } else {
      console.log('No "after" state found in CDC payload:', payload);
    }
  }
}
