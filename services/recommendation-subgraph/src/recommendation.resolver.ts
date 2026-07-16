import { Resolver, Query, Mutation, Args, Int, Float, ObjectType, Field } from '@nestjs/graphql';
import axios from 'axios';

const REC_SERVICE_URL = process.env.RECOMMENDATION_SERVICE_URL || 'http://localhost:8000';

@ObjectType()
export class Recommendation {
  @Field(() => Int)
  id: number;

  @Field(() => Float)
  score: number;

  @Field()
  name: string;

  @Field({ nullable: true })
  description?: string;
}

@ObjectType()
export class IndexResult {
  @Field()
  status: string;

  @Field()
  message: string;
}

@Resolver()
export class RecommendationResolver {
  @Query(() => [Recommendation], { description: 'Search for similar sneakers/streetwear using vector similarity' })
  async recommendations(
    @Args('query') query: string,
    @Args('limit', { type: () => Int, defaultValue: 3 }) limit: number,
  ): Promise<Recommendation[]> {
    console.log(`[Rec Subgraph] recommendations query: query="${query}", limit=${limit}`);
    const res = await axios.get(`${REC_SERVICE_URL}/recommend`, {
      params: { query, limit },
    });
    return res.data.recommendations.map((r: any) => ({
      id: r.id,
      score: r.score,
      name: r.name,
      description: r.description,
    }));
  }

  @Mutation(() => IndexResult, { description: 'Index a new product into the vector catalog' })
  async indexProduct(
    @Args('id', { type: () => Int }) id: number,
    @Args('name') name: string,
    @Args('description') description: string,
  ): Promise<IndexResult> {
    console.log(`[Rec Subgraph] indexProduct mutation: id=${id}, name="${name}"`);
    const res = await axios.post(`${REC_SERVICE_URL}/index`, {
      id,
      name,
      description,
    });
    return { status: res.data.status, message: res.data.message };
  }
}
