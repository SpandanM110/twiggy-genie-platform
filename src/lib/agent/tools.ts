import type { AuthenticatedUser } from "@/lib/auth";
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "@/lib/commerce";
import { isAppError } from "@/lib/errors";
import {
  addToCartInputSchema,
  placeOrderInputSchema,
  searchRestaurantsInputSchema,
} from "@/lib/contracts";
import { z } from "zod";

export interface OpenAiToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const GENIE_TOOLS: OpenAiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "search_restaurants",
      description:
        "Search open restaurants using city, cuisine, dietary preference, max price, rating, and ETA.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search term for restaurant name or cuisine" },
          city: { type: "string", description: "City name (e.g., Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai)" },
          cuisine: { type: "string", description: "Cuisine filter" },
          diet: { type: "string", enum: ["veg", "jain", "eggetarian", "nonveg"] },
          vegOnly: { type: "boolean" },
          maxPrice: { type: "number", description: "Max dish price in rupees" },
          minRating: { type: "number", description: "Minimum rating 0-5" },
          openOnly: { type: "boolean", default: true },
          maxEtaMinutes: { type: "number", description: "Maximum ETA in minutes" },
          limit: { type: "integer", default: 10 },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_menu",
      description:
        "Retrieve the menu for a restaurant ID (e.g., R001), including prices in rupees, dietary tags, Jain-friendliness, allergens, spice level, and ETA.",
      parameters: {
        type: "object",
        properties: {
          restaurantId: { type: "string", description: "Restaurant ID such as R001" },
          diet: { type: "string", enum: ["veg", "jain", "eggetarian", "nonveg"] },
          maxPrice: { type: "number" },
          spiceLevelMin: { type: "integer", minimum: 0, maximum: 5 },
          includeUnsafe: { type: "boolean", default: true },
        },
        required: ["restaurantId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_to_cart",
      description:
        "Add an available dish ID (e.g., D0001) to the authenticated user's cart. Backend strictly enforces restaurant open status, diet, and allergens.",
      parameters: {
        type: "object",
        properties: {
          dishId: { type: "string", description: "Dish ID such as D0001" },
          quantity: { type: "integer", minimum: 1, maximum: 50, default: 1 },
          specialInstructions: { type: "string" },
          replaceCart: { type: "boolean", default: false },
        },
        required: ["dishId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "view_cart",
      description: "View the authenticated user's current cart with server-calculated totals.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "preview_order",
      description:
        "Validate the current cart and generate a single-use confirmationId bound to the cart version. Required before place_order.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "place_order",
      description:
        "Place an order ONLY after explicit user confirmation using confirmationId from preview_order. Orders over ₹2,000 require highValueConfirmed: true.",
      parameters: {
        type: "object",
        properties: {
          confirmationId: { type: "string" },
          highValueConfirmed: { type: "boolean", default: false },
        },
        required: ["confirmationId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "track_order",
      description: "Track status and ETA for an order belonging to the authenticated user.",
      parameters: {
        type: "object",
        properties: { orderId: { type: "string" } },
        required: ["orderId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancel_order",
      description: "Cancel an eligible order (PLACED or ACCEPTED) belonging to the user.",
      parameters: {
        type: "object",
        properties: { orderId: { type: "string" } },
        required: ["orderId"],
      },
    },
  },
];

const getMenuSchema = z.object({
  restaurantId: z.string().trim().min(1).max(40),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  maxPrice: z.number().positive().max(50000).optional(),
  spiceLevelMin: z.number().int().min(0).max(5).optional(),
  includeUnsafe: z.boolean().optional().default(true),
});

const orderIdSchema = z.object({
  orderId: z.string().trim().min(1).max(128),
});

export async function executeGenieTool(
  toolName: string,
  rawArgs: unknown,
  user: AuthenticatedUser,
  options?: {
    previewedThisTurn?: boolean;
    explicitConfirmThisTurn?: boolean;
    explicitHighValueThisTurn?: boolean;
  },
): Promise<{ ok: boolean; data: unknown; cartChanged?: boolean; stopLoopAfterPreview?: boolean }> {
  try {
    switch (toolName) {
      case "search_restaurants": {
        const args = searchRestaurantsInputSchema.parse(rawArgs ?? {});
        const data = await searchRestaurants(args, user);
        return { ok: true, data };
      }
      case "get_menu": {
        const args = getMenuSchema.parse(rawArgs ?? {});
        const data = await getMenu(args.restaurantId, user, args);
        return { ok: true, data };
      }
      case "add_to_cart": {
        const args = addToCartInputSchema.parse(rawArgs ?? {});
        const data = await addToCart(user, args);
        return { ok: true, data, cartChanged: true };
      }
      case "view_cart": {
        const data = await viewCart(user);
        return { ok: true, data };
      }
      case "preview_order": {
        const data = await previewOrder(user);
        return { ok: true, data, stopLoopAfterPreview: true };
      }
      case "place_order": {
        if (options?.previewedThisTurn) {
          return {
            ok: false,
            data: {
              error:
                "Order placement cannot occur in the same turn as preview_order. Present the summary and wait for explicit user approval in the next message.",
              code: "SAME_TURN_CONFIRMATION_BLOCKED",
            },
          };
        }
        if (!options?.explicitConfirmThisTurn) {
          return {
            ok: false,
            data: {
              error:
                "Explicit user approval is required before calling place_order (ambiguous phrases like 'looks good' or 'maybe' do not authorize placement).",
              code: "USER_APPROVAL_REQUIRED",
            },
          };
        }
        const args = placeOrderInputSchema.parse(rawArgs ?? {});
        const { approveOrderConfirmation } = await import("@/lib/commerce");
        await approveOrderConfirmation(user, args.confirmationId, {
          approveHighValue: Boolean(options?.explicitHighValueThisTurn),
        });
        const data = await placeOrder(user, {
          confirmationId: args.confirmationId,
          highValueConfirmed: Boolean(options?.explicitHighValueThisTurn),
          requireStoredApproval: true,
        });
        return { ok: true, data, cartChanged: true };
      }
      case "track_order": {
        const args = orderIdSchema.parse(rawArgs ?? {});
        const data = await trackOrder(user, args.orderId);
        return { ok: true, data };
      }
      case "cancel_order": {
        const args = orderIdSchema.parse(rawArgs ?? {});
        const data = await cancelOrder(user, args.orderId);
        return { ok: true, data };
      }
      default:
        return {
          ok: false,
          data: { error: `Unknown tool "${toolName}".`, code: "UNKNOWN_TOOL" },
        };
    }
  } catch (err) {
    if (isAppError(err)) {
      return {
        ok: false,
        data: { error: err.message, code: err.code, details: err.details },
      };
    }
    return {
      ok: false,
      data: {
        error: err instanceof Error ? err.message : "Tool execution failed",
        code: "TOOL_ERROR",
      },
    };
  }
}
