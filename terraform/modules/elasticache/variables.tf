variable "environment" {
  type        = string
  description = "Deployment environment"
}

variable "vpc_id" {
  type        = string
  description = "Target VPC ID"
}

variable "private_subnets" {
  type        = list(string)
  description = "List of private subnet IDs for ElastiCache Redis subnet group"
}
