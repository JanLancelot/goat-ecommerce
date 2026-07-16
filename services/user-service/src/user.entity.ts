import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('users')
export class UserEntity {
  @PrimaryColumn()
  id: string;

  @Column({ unique: true })
  email: string;

  @Column()
  name: string;

  @Column({ default: false, name: 'is_seller' })
  isSeller: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
