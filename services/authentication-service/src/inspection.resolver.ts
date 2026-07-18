import { Resolver, Query, Mutation, Args, ID, ObjectType, Field } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { InspectionService } from './inspection.service';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';

@ObjectType()
export class Inspection {
  @Field(() => ID)
  id: string;

  @Field()
  orderId: string;

  @Field()
  itemId: string;

  @Field()
  status: string; // PENDING, PASSED, FAILED

  @Field(() => [String], { nullable: true })
  checklist: string[];

  @Field({ nullable: true })
  photoUrl?: string;

  @Field({ nullable: true })
  decision?: string;
}

@Resolver(() => Inspection)
@UseGuards(RolesGuard)
export class InspectionResolver {
  constructor(private readonly inspectionService: InspectionService) {}

  @Query(() => Inspection, { nullable: true })
  @Roles('admin')
  async inspection(@Args('orderId', { type: () => ID }) orderId: string): Promise<Inspection | null> {
    console.log('[Authentication Service] GraphQL query inspection called:', orderId);
    return this.inspectionService.findOne(orderId);
  }

  @Query(() => [Inspection])
  @Roles('admin')
  async inspections(): Promise<Inspection[]> {
    console.log('[Authentication Service] GraphQL query inspections called');
    return this.inspectionService.findAll();
  }

  @Mutation(() => Inspection)
  @Roles('admin')
  async submitInspection(
    @Args('orderId') orderId: string,
    @Args('decision') decision: 'PASS' | 'FAIL',
    @Args('checklist', { type: () => [String] }) checklist: string[],
    @Args('photoUrl', { defaultValue: '' }) photoUrl: string,
  ): Promise<Inspection> {
    console.log('[Authentication Service] GraphQL mutation submitInspection called:', { orderId, decision, checklist });
    return this.inspectionService.submit(orderId, decision, checklist, photoUrl);
  }
}
