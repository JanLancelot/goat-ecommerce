import { Resolver, Query, Mutation, Args, ID, ObjectType, Field } from '@nestjs/graphql';
import { UserService } from './user.service';

@ObjectType()
export class User {
  @Field(() => ID)
  id: string;

  @Field()
  email: string;

  @Field()
  name: string;

  @Field()
  isSeller: boolean;
}

@Resolver(() => User)
export class UserResolver {
  constructor(private readonly userService: UserService) {}

  @Query(() => User, { nullable: true })
  async user(@Args('id', { type: () => ID }) id: string): Promise<User | null> {
    console.log('GraphQL Query user called:', id);
    const entity = await this.userService.findOne(id);
    if (!entity) return null;
    return {
      id: entity.id,
      email: entity.email,
      name: entity.name,
      isSeller: entity.isSeller,
    };
  }

  @Mutation(() => User)
  async registerUser(
    @Args('id', { type: () => ID }) id: string,
    @Args('email') email: string,
    @Args('name') name: string,
    @Args('isSeller', { defaultValue: false }) isSeller: boolean,
  ): Promise<User> {
    console.log('GraphQL Mutation registerUser called:', { id, email, name, isSeller });
    const entity = await this.userService.create(id, email, name, isSeller);
    return {
      id: entity.id,
      email: entity.email,
      name: entity.name,
      isSeller: entity.isSeller,
    };
  }
}
