import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { UserService } from './user.service';

interface GetUserRequest {
  userId: string;
}

interface GetUserResponse {
  id: string;
  email: string;
  name: string;
  isSeller: boolean;
}

interface ValidateUserRequest {
  userId: string;
}

interface ValidateUserResponse {
  isValid: boolean;
  errorMessage: string;
}

@Controller()
export class UserController {
  constructor(private readonly userService: UserService) {}

  @GrpcMethod('UserService', 'GetUser')
  async getUser(data: GetUserRequest): Promise<GetUserResponse> {
    console.log('gRPC GetUser called:', data);
    const user = await this.userService.findOne(data.userId);
    if (!user) {
      throw new Error('User not found');
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      isSeller: user.isSeller,
    };
  }

  @GrpcMethod('UserService', 'ValidateUser')
  async validateUser(data: ValidateUserRequest): Promise<ValidateUserResponse> {
    console.log('gRPC ValidateUser called:', data);
    const user = await this.userService.findOne(data.userId);
    if (!user) {
      return { isValid: false, errorMessage: 'User not found' };
    }
    return { isValid: true, errorMessage: '' };
  }
}
