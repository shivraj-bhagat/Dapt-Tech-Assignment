# Dapt Tech Assignment - Workflow Engine

## 🚀 Project Overview

This project is a **Dapt Tech assignment** that demonstrates the implementation of a sophisticated **Workflow Engine** built with NestJS. The workflow engine is designed to handle complex business processes with features like task orchestration, dependency management, error handling, retry mechanisms, and parallel execution.

### 🎯 What This Project Is About

The project showcases a production-ready workflow engine that can:
- **Execute complex workflows** with multiple interdependent tasks
- **Handle task dependencies** and ensure proper execution order
- **Support parallel task execution** with configurable concurrency limits
- **Implement retry mechanisms** with exponential backoff for failed tasks
- **Provide timeout handling** for long-running operations
- **Offer event-driven architecture** for workflow lifecycle management
- **Include cleanup services** for resource management and workflow termination

## 🏗️ Technical Architecture

### Core Technologies
- **NestJS 11** - Modern Node.js framework with TypeScript support
- **TypeScript 5.7** - Strongly typed JavaScript for better code quality
- **Event Emitter** - For workflow lifecycle event management
- **Scheduled Tasks** - For automated cleanup and maintenance
- **Swagger/OpenAPI** - API documentation and testing interface

### Key Components

#### 1. Workflow Engine Service (`WorkflowEngineService`)
- **Task Orchestration**: Manages task execution order and dependencies
- **Concurrency Control**: Configurable parallel execution limits
- **Retry Logic**: Exponential backoff with configurable retry attempts
- **Timeout Management**: Prevents hanging workflows
- **State Management**: Tracks workflow and task execution states

#### 2. Workflow Builder (`WorkflowBuilder`)
- **Fluent API**: Chainable methods for workflow definition
- **Task Registration**: Easy task addition with configuration
- **Dependency Management**: Declarative task dependency specification
- **Parallel Workflows**: Support for concurrent task execution

#### 3. Task Step Decorator (`@TaskStep`)
- **Class-based Workflows**: Define workflows using decorators
- **Automatic Registration**: Tasks are automatically discovered and registered
- **Metadata Support**: Rich task configuration through decorator parameters

#### 4. Event System
- **Workflow Events**: Start, progress, completion, and error events
- **Task Events**: Individual task lifecycle events
- **Event Listeners**: Customizable event handling and logging

#### 5. Cleanup Service (`WorkflowCleanupService`)
- **Resource Management**: Automatic cleanup of completed workflows
- **Emergency Cleanup**: Force termination of running workflows
- **Expiration Handling**: Cleanup of stale workflow instances

### Architecture Patterns
- **Service Layer Pattern**: Business logic separation
- **Builder Pattern**: Fluent workflow construction
- **Decorator Pattern**: Task step registration
- **Event-Driven Architecture**: Loose coupling through events
- **Dependency Injection**: NestJS IoC container usage

## 🛠️ Setup Instructions

### Prerequisites
- **Node.js** (version 22 or higher)
- **Yarn** package manager (or npm)
- **Git** for version control

### Installation Steps

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd dapt-tech-assignment
   ```

2. **Install dependencies**
   ```bash
   yarn install
   # or
   npm install
   ```

3. **Environment Configuration**
   ```bash
   # Copy environment file (if exists)
   cp .env.example .env
   
   # Configure your environment variables
   # The app will use default values if no .env file is present
   ```

4. **Build the project**
   ```bash
   yarn build
   # or
   npm run build
   ```

5. **Start the application**
   ```bash
   # Development mode with hot reload
   yarn start:dev
   
   # Production mode
   yarn start:prod
   
   # Debug mode
   yarn start:debug
   ```

### Available Scripts

| Script | Description |
|--------|-------------|
| `yarn start` | Start the application |
| `yarn start:dev` | Start in development mode with watch |
| `yarn start:debug` | Start in debug mode |
| `yarn start:prod` | Start production build |
| `yarn build` | Build the application |
| `yarn build:clean` | Clean build (remove dist and rebuild) |
| `yarn format` | Format code with Prettier |
| `yarn lint` | Run ESLint with auto-fix |
| `yarn lint:check` | Check code style without fixing |

## 🧪 Testing

### Running Tests

The project includes comprehensive testing with Jest for both unit and end-to-end tests.

#### Unit Tests
```bash
# Run all unit tests
yarn test

# Run tests in watch mode
yarn test:watch

# Run tests with coverage
yarn test:cov
```

#### End-to-End Tests
```bash
# Run E2E tests
yarn test:e2e
```

#### Test Coverage
```bash
# Generate coverage report
yarn test:cov

# Coverage report will be available in the `coverage/` directory
```

### Test Structure
- **Unit Tests**: Located alongside source files with `.spec.ts` extension
- **E2E Tests**: Located in `test/` directory
- **Test Configuration**: Jest configuration in `package.json` and `test/jest-e2e.json`

### Example Test Files
- `workflow-engine.service.spec.ts` - Workflow engine service tests
- `workflow.builder.spec.ts` - Workflow builder tests
- `workflow.e2e-spec.ts` - End-to-end workflow tests

## 📚 API Documentation

Once the application is running, you can access the Swagger API documentation at:

```
http://localhost:3000/api
```

The API includes endpoints for:
- **Workflow Execution**: Run different types of workflows
- **Workflow Management**: Monitor and control running workflows
- **Cleanup Operations**: Emergency and manual cleanup procedures

## 🔧 Development

### Code Quality Tools
- **ESLint**: Code linting and style enforcement
- **Prettier**: Code formatting
- **TypeScript**: Static type checking

### Development Workflow
1. Make changes to source files
2. Run linting: `yarn lint:check`
3. Format code: `yarn format`
4. Run tests: `yarn test`
5. Build project: `yarn build`

## 📁 Project Structure

```
src/
├── workflow/                    # Core workflow engine
│   ├── controllers/            # API endpoints
│   ├── decorators/            # Task step decorators
│   ├── enums/                 # Workflow and task enums
│   ├── errors/                # Custom error classes
│   ├── examples/              # Example workflow implementations
│   ├── interceptors/          # Response interceptors
│   ├── interfaces/            # TypeScript interfaces
│   ├── workflow-engine.service.ts    # Core engine logic
│   ├── workflow.builder.ts           # Workflow builder
│   ├── workflow.module.ts            # Module configuration
│   └── workflow-cleanup.service.ts   # Cleanup service
├── config/                     # Configuration management
├── common/                     # Shared utilities and enums
└── main.ts                     # Application entry point
```

## 🚀 Getting Started with Workflows

### Simple Sequential Workflow
```typescript
import { SimpleWorkflowExample } from './workflow/examples/simple.workflow';

const workflow = SimpleWorkflowExample.createSimpleWorkflow();
const result = await workflowEngine.run(workflow);
```

### Parallel Workflow
```typescript
const parallelWorkflow = SimpleWorkflowExample.createParallelWorkflow();
const result = await workflowEngine.run(parallelWorkflow);
```

### Custom Workflow with Decorators
```typescript
import { DataProcessingWorkflow } from './workflow/examples/data-processing.workflow';

const processor = new DataProcessingWorkflow();
const result = await workflowEngine.run(processor.buildWorkflow());
```
