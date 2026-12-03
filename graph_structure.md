# SafarSync: LangGraph Architecture

This diagram represents the exact flow of data and agent interactions in your current AI Service. This is a highly advanced architecture utilizing conditional routing, parallel execution (fan-out/fan-in), and human-in-the-loop reflection.

```mermaid
flowchart TD
    %% Node Styling
    classDef startEnd fill:#f87171,stroke:#b91c1c,stroke-width:2px,color:white,font-weight:bold;
    classDef primary fill:#3b82f6,stroke:#1d4ed8,stroke-width:2px,color:white,font-weight:bold;
    classDef router fill:#8b5cf6,stroke:#6d28d9,stroke-width:2px,color:white,font-weight:bold;
    classDef parallel fill:#10b981,stroke:#047857,stroke-width:2px,color:white,font-weight:bold;
    classDef critic fill:#f59e0b,stroke:#b45309,stroke-width:2px,color:white,font-weight:bold;
    classDef stop fill:#ef4444,stroke:#991b1b,stroke-width:2px,color:white,font-weight:bold;

    %% Nodes
    START(["START"]):::startEnd
    Supervisor["Supervisor Agent<br>(System Setup)"]:::primary
    Planner["Planner Agent<br>(Extracts Requirements)"]:::primary
    Router{"Router Node"}:::router
    Clarification["Clarification Node<br>(Asks User for Info)"]:::stop
    PlanningCoordinator["Planning Coordinator<br>(Triggers Parallel Search)"]:::primary
    
    Hotel["Hotel Specialist"]:::parallel
    Flight["Flight Specialist"]:::parallel
    Itinerary["Itinerary Specialist"]:::parallel
    
    Critic{"Critic Agent<br>(Validates Math/Constraints)"}:::critic
    Composer["Response Composer<br>(Generates Final Plan)"]:::primary
    END(["END"]):::startEnd

    %% Edges
    START --> Supervisor
    Supervisor --> Planner
    Planner --> Router
    
    %% Conditional Routing 1
    Router -- "Missing Info" --> Clarification
    Router -- "Complete Info" --> PlanningCoordinator
    Clarification --> END
    
    %% Fan-Out (Parallel Execution)
    PlanningCoordinator --> Hotel
    PlanningCoordinator --> Flight
    PlanningCoordinator --> Itinerary
    
    %% Fan-In
    Hotel --> Critic
    Flight --> Critic
    Itinerary --> Critic
    
    %% Conditional Routing 2 (Reflection)
    Critic -- "Budget/Constraints Failed" --> END
    Critic -- "Approved" --> Composer
    
    Composer --> END
```

### Key Architectural Highlights (Great for Resumes):
1. **Dynamic Routing**: The `Router` node dynamically decides whether to proceed to planning or pause the graph to ask the user for missing fields.
2. **Parallel Fan-Out / Fan-In**: The `PlanningCoordinator` spins up three separate specialists (`Hotel`, `Flight`, `Itinerary`) simultaneously. This drastically reduces API wait times. The graph then waits for all three to finish (Fan-In) before moving to the Critic.
3. **Reflective Human-in-the-Loop**: The `Critic Agent` evaluates the output of the specialists against the constraints established by the `Planner`. If the constraints (e.g. Budget) are violated by real API prices, the graph immediately routes to `END` to trigger user intervention, ensuring strict adherence to user parameters.
