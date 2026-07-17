import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('inspections')
export class InspectionEntity {
  @PrimaryColumn()
  id: string;

  @Column({ name: 'order_id' })
  orderId: string;

  @Column({ name: 'item_id' })
  itemId: string;

  @Column({ default: 'PENDING' })
  status: string; // PENDING, PASSED, FAILED

  @Column('simple-array', { nullable: true })
  checklist: string[];

  @Column({ name: 'photo_url', nullable: true })
  photoUrl: string;

  @Column({ nullable: true })
  decision: string; // PASS, FAIL

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
