terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# --- VPC Infrastructure ---
resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name        = "${var.environment}-vpc"
    Environment = var.environment
  }
}

resource "aws_subnet" "public_1" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.1.0/24"
  availability_zone = "${var.aws_region}a"
  tags              = { Name = "${var.environment}-public-subnet-1" }
}

resource "aws_subnet" "public_2" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.2.0/24"
  availability_zone = "${var.aws_region}b"
  tags              = { Name = "${var.environment}-public-subnet-2" }
}

resource "aws_subnet" "private_1" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.3.0/24"
  availability_zone = "${var.aws_region}a"
  tags              = { Name = "${var.environment}-private-subnet-1" }
}

resource "aws_subnet" "private_2" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.4.0/24"
  availability_zone = "${var.aws_region}b"
  tags              = { Name = "${var.environment}-private-subnet-2" }
}

# --- Modular Microservice Dependencies ---
module "eks" {
  source          = "./modules/eks"
  environment     = var.environment
  vpc_id          = aws_vpc.main.id
  private_subnets = [aws_subnet.private_1.id, aws_subnet.private_2.id]
  public_subnets  = [aws_subnet.public_1.id, aws_subnet.public_2.id]
}

module "rds" {
  source          = "./modules/rds"
  environment     = var.environment
  vpc_id          = aws_vpc.main.id
  private_subnets = [aws_subnet.private_1.id, aws_subnet.private_2.id]
}

module "msk" {
  source          = "./modules/msk"
  environment     = var.environment
  vpc_id          = aws_vpc.main.id
  private_subnets = [aws_subnet.private_1.id, aws_subnet.private_2.id]
}

module "elasticache" {
  source          = "./modules/elasticache"
  environment     = var.environment
  vpc_id          = aws_vpc.main.id
  private_subnets = [aws_subnet.private_1.id, aws_subnet.private_2.id]
}
