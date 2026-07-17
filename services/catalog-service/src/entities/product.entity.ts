import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { SkuEntity } from './sku.entity';

@Entity('products')
export class ProductEntity {
  @PrimaryColumn()
  id: string;

  @Column()
  name: string;

  @Column()
  brand: string;

  @Column()
  model: string;

  @Column({ nullable: true })
  colorway: string;

  @Column({ default: 'SNEAKERS' })
  category: string; // SNEAKERS, STREETWEAR, COLLECTIBLES

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ nullable: true })
  image: string;

  @OneToMany(() => SkuEntity, (sku) => sku.product, { cascade: true })
  skus: SkuEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
