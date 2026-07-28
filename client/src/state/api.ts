import { cleanParams, createNewUserInDatabase, withToast } from "@/lib/utils";
import { toast } from "sonner";
import { Application, Lease, Manager, Payment, Property, Tenant } from "@/types/prismaTypes";
import { createApi, fetchBaseQuery, retry } from "@reduxjs/toolkit/query/react";
import { fetchAuthSession, getCurrentUser } from "aws-amplify/auth";
import { FiltersState } from ".";

const isDevBypass = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true";

function getDevUser(): { id: string; role: string } | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("dev_user");
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// Retry failed requests with exponential backoff (handles poor network)
const rawBaseQuery = retry(
  fetchBaseQuery({
    baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
    prepareHeaders: async (headers) => {
      if (isDevBypass) {
        const devUser = getDevUser();
        if (devUser) {
          headers.set("x-dev-user-id", devUser.id);
          headers.set("x-dev-user-role", devUser.role);
          return headers;
        }
      }

      const session = await fetchAuthSession();
      const { idToken } = session.tokens ?? {};

      if (idToken) {
        headers.set("Authorization", `Bearer ${idToken}`);
      }

      return headers;
    },
  }),
  { maxRetries: 3 }
);

// Admin session enforcement: if the server returns 401 with a session-related
// code (idle_timeout, absolute_timeout, superseded, no_session, logged_out),
// bounce the admin user back to /admin-login. Toast first so they understand
// why. Pass-through for non-admin contexts (regular auth errors handled
// elsewhere).
const ADMIN_SESSION_EXPIRY_CODES = new Set([
  "idle_timeout",
  "absolute_timeout",
  "superseded",
  "no_session",
  "logged_out",
]);

const baseQueryWithRetry: typeof rawBaseQuery = async (args, api, extraOptions) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  if (result.error?.status === 401 && typeof window !== "undefined") {
    const data = result.error.data as { code?: string; message?: string } | undefined;
    const code = data?.code;
    if (code && ADMIN_SESSION_EXPIRY_CODES.has(code)) {
      const onAdminPage = window.location.pathname.startsWith("/admin");
      if (onAdminPage && window.location.pathname !== "/admin-login") {
        const message =
          code === "superseded"
            ? "Your session was superseded by a sign-in elsewhere."
            : code === "absolute_timeout"
              ? "Your 8-hour session ended. Sign in again."
              : code === "idle_timeout"
                ? "You were signed out for inactivity."
                : "Sign in to the admin portal.";
        try {
          toast.warning(message);
        } catch {
          // toast import shouldn't fail; ignore if it does
        }
        window.location.replace("/admin-login");
      }
    }
  }
  return result;
};

export interface FinancialActivityEntry {
  id: string;
  category: "application_fee" | "move_in" | "rent" | "booking" | "refund" | "payout";
  direction: "in" | "out";
  title: string;
  propertyName?: string;
  counterparty?: string;
  amount: number;
  status: string;
  date: string;
  reference?: string | null;
  receipt?: { type: "application-fee" | "move-in" | "rent"; refId: number } | null;
}

export interface LeaseClauseCatalog {
  defaults: { key: string; category: "tenant" | "landlord" | "general"; text: string; isCore: boolean; excluded: boolean }[];
  custom: { category: "tenant" | "landlord" | "general"; text: string }[];
}

export interface OpsPaginated<T = any> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface OpsListArgs {
  status?: string;
  q?: string;
  propertyId?: number;
  landlordCognitoId?: string;
  // Portfolio assignment scope. "mine" / "unassigned" / all (default), or a
  // specific agent id. PropertyOps agents are always scoped server-side.
  assignment?: "mine" | "unassigned";
  opsAgentId?: number;
  page?: number;
  pageSize?: number;
}

export interface OpsSearchHit {
  type: "landlord" | "property" | "tenant" | "lease";
  id: string | number;
  title: string;
  subtitle: string;
  href: string;
}
export interface OpsSearchResults {
  landlords: OpsSearchHit[];
  properties: OpsSearchHit[];
  tenants: OpsSearchHit[];
  leases: OpsSearchHit[];
}

export interface OpsBulkResult {
  succeeded: number[];
  failed: { id: number; reason: string }[];
  total: number;
}

// Build an ops list query string from the shared list args.
const opsQs = (args: OpsListArgs = {}): string => {
  const p = new URLSearchParams();
  if (args.status) p.set("status", args.status);
  if (args.q) p.set("q", args.q);
  if (args.propertyId) p.set("propertyId", String(args.propertyId));
  if (args.landlordCognitoId) p.set("landlordCognitoId", args.landlordCognitoId);
  if (args.assignment) p.set("assignment", args.assignment);
  if (args.opsAgentId) p.set("opsAgentId", String(args.opsAgentId));
  if (args.page) p.set("page", String(args.page));
  if (args.pageSize) p.set("pageSize", String(args.pageSize));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const api = createApi({
  baseQuery: baseQueryWithRetry,
  reducerPath: "api",
  // Keep unused data cached longer (helps with poor network)
  keepUnusedDataFor: 300, // 5 minutes default
  // Safety net for staleness: refetch active queries when the tab regains focus
  // or the network reconnects. Real-time socket events still drive most live
  // updates (see (dashboard)/layout.tsx EVENT_TAGS); this catches anything an
  // event missed — especially admin/ops dashboards. setupListeners() in
  // state/redux.tsx wires the browser focus/online events that trigger these.
  refetchOnFocus: true,
  refetchOnReconnect: true,
  // State that this API will manage and save in the Redux store
  tagTypes: ["Tenants", "Managers", "Properties", "PropertyDetails", "Leases", "Payments", "Applications", "AdminListings", "AdminUsers", "AdminReports", "AdminAnalytics", "Reviews", "Conversations", "Messages", "Notifications", "Maintenance", "SavedSearches", "AuthUser", "Subscriptions", "Bookings", "Refunds", "Landlords", "OwnershipVerifications", "PayoutAccounts", "PaymentSplits", "Invoices", "Escrow", "Payouts", "SupportTickets", "SupportTicketDetail", "FaqArticles", "CannedResponses", "LandlordSubscriptions", "Admins", "AdminInvitations", "AuditLog", "FourEyes", "PlatformSettings"],
  // This is where we define our endpoints
  // Queries are used for fetching data (e.g., GET requests)
  endpoints: (build) => ({
    getAuthUser: build.query<User, void>({
      queryFn: async (_, _queryApi, _extraOptions, fetchWithBQ) => {
        try {
          // Dev bypass: use localStorage dev_user instead of Cognito
          if (isDevBypass) {
            const devUser = getDevUser();
            if (devUser) {
              const endpoint = devUser.role === "admin"
                ? `/admin/me/${devUser.id}`
                : devUser.role === "manager"
                ? `/managers/${devUser.id}`
                : devUser.role === "landlord"
                ? `/landlords/${devUser.id}`
                : `/tenants/${devUser.id}`;
              const resp = await fetchWithBQ(endpoint);
              if (resp.error) return { error: "Dev user not found in database" };
              return {
                data: {
                  cognitoInfo: { userId: devUser.id, username: devUser.id } as any,
                  userInfo: resp.data as Tenant | Manager,
                  userRole: devUser.role,
                },
              };
            }
            return { error: "No dev user selected" };
          }

          const session = await fetchAuthSession();
          const { idToken } = session.tokens ?? {};
          const user = await getCurrentUser();
          const userRole = idToken?.payload["custom:role"] as string;

          const endpoint = userRole === "manager"
            ? `/managers/${user.userId}`
            : userRole === "landlord"
            ? `/landlords/${user.userId}`
            : userRole === "admin"
            ? `/admin/me/${user.userId}`
            : `/tenants/${user.userId}`;

          let userDetailsResponse = await fetchWithBQ(endpoint);

          if (userDetailsResponse.error && userDetailsResponse.error.status === 404) {
            // Admins are invite-only — never auto-create. Surface the 404 so
            // RequireAdminTier can render "Section restricted" rather than
            // silently bootstrapping a tenant row for the admin's cognitoId.
            if (userRole === "admin") {
              return { error: "Admin profile not found for this account." };
            }
            userDetailsResponse = await createNewUserInDatabase(
              user,
              idToken,
              userRole,
              fetchWithBQ
            )
          }

          return {
            data: {
              cognitoInfo: {...user},
              userInfo: userDetailsResponse.data as Tenant | Manager,
              userRole
            }
          }
        } catch (error: any) {
          return { error: error.message || "Failed to fetch user details" };
        }
      }
    }),

    // PROPERTY RELATED ENDPOINTS
    getProperties: build.query<
      { properties: (Property & { distanceMeters?: number })[]; pagination: { page: number; limit: number; total: number; totalPages: number }; nearbyCities?: string[]; searchRadiusKm?: number },
      Partial<FiltersState> & { favoriteIds?: number[]; page?: number; limit?: number }
    >({
      query: (filters) => {
        const params = cleanParams({
          location: filters.location,
          priceMin: filters.priceRange?.[0],
          priceMax: filters.priceRange?.[1],
          beds: filters.beds,
          baths: filters.baths,
          propertyType: filters.propertyType,
          squareFeetMin: filters.squareFeet?.[0],
          squareFeetMax: filters.squareFeet?.[1],
          amenities: filters.amenities?.join(","),
          availableFrom: filters.availableFrom,
          favoriteIds: filters.favoriteIds?.join(","),
          latitude: filters.coordinates?.[1],
          longitude: filters.coordinates?.[0],
          neighborhood: filters.neighborhood,
          isFurnished: filters.isFurnished,
          isServiced: filters.isServiced,
          listingMode: filters.listingMode,
          page: filters.page,
          limit: filters.limit,
        });

        return { url: "properties", params };
      },
      providesTags: (result) =>
        result?.properties
          ? [
            ...result.properties.map(({ id }) => ({ type: "Properties" as const, id })),
            { type: "Properties", id: "LIST" },
          ]
          : [{ type: "Properties", id: "LIST" }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to fetch properties."
        });
      }
    }),

    getProperty: build.query<Property, number>({
      query: (id) => `properties/${id}`,
      providesTags: (result, error, id) => [{ type: "PropertyDetails", id }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to load property details."
        });
      }
    }),

    // TENANT RELATED ENPOINTS
    getTenant: build.query<Tenant, string>({
      query: (cognitoId) => `tenants/${cognitoId}`,
      providesTags: (result) => [{ type: "Tenants", id: result?.id }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to load tenant profile."
        });
      }
    }),
    
    getCurrentResidences: build.query<Property[], string>({
      query: (cognitoId) => `tenants/${cognitoId}/current-residences`,
      providesTags: (result) => 
        result
          ? [
            ...result.map(({ id }) => ({ type: "Properties" as const, id })),
            { type: "Properties", id: "LIST" } // Use "LIST" when a mutation impacts the entire collection
          ]
          : [
            { type: "Properties", id: "LIST" }
          ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to fetch current residences."
        });
      }
    }),

    // Mutation is used for anything that changes data (e.g., POST, PUT, DELETE)
    // We are receiving Tenant from the backend and sending cognitoId & Partial<Tenant> to update
    updateTenantSettings: build.mutation<Tenant, {cognitoId: string} & Partial<Tenant>>({
      query: ({ cognitoId, ...updatedTenant }) => ({
        url: `/tenants/${cognitoId}`,
        method: "PUT",
        body: updatedTenant,
      }),
      // Fetch new data after mutation
      // This will refetch the tenant data after updating
      invalidatesTags: (result) => result ? [{ type: "Tenants", id: result.id }] : [],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Settings updated successfully!",
          error: "Failed to update settings."
        });
      }
    }),

    addFavoriteProperty: build.mutation<Tenant, { cognitoId: string; propertyId: number}>({
      query: ({ cognitoId, propertyId }) => ({
        url: `tenants/${cognitoId}/favorites/${propertyId}`,
        method: "POST"
      }),
      invalidatesTags: (result) => [
        { type: 'Tenants', id: result?.id },
        { type: 'Properties', id: "LIST" },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Added to favorites!",
          error: "Failed to add to favorites."
        });
      }
    }),
    
    removeFavoriteProperty: build.mutation<Tenant, { cognitoId: string; propertyId: number}>({
      query: ({ cognitoId, propertyId }) => ({
        url: `tenants/${cognitoId}/favorites/${propertyId}`,
        method: "DELETE"
      }),
      invalidatesTags: (result) => [
        { type: 'Tenants', id: result?.id },
        { type: 'Properties', id: "LIST" },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Removed from favorites!",
          error: "Failed to remove from favorites."
        });
      }
    }),

    // MANAGER RELATED ENDPOINTS
    getManagerProperties: build.query<Property[], string>({
      query: (cognitoId) => `managers/${cognitoId}/properties`,
      providesTags: (result) => 
        result
          ? [
            ...result.map(({ id }) => ({ type: "Properties" as const, id })),
            { type: "Properties", id: "LIST" } // Use "LIST" when a mutation impacts the entire collection
          ]
          : [
            { type: "Properties", id: "LIST" }
          ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to load manager properties."
        });
      }
    }),

    updateManagerSettings: build.mutation<Manager, {cognitoId: string} & Partial<Manager>>({
      query: ({ cognitoId, ...updatedManager }) => ({
        url: `/managers/${cognitoId}`,
        method: "PUT",
        body: updatedManager,
      }),
      invalidatesTags: (result) => [{ type: 'Managers', id: result?.id }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Settings updated successfully!",
          error: "Failed to update settings."
        });
      }
    }),

    uploadAgencyLogo: build.mutation<Manager, { cognitoId: string; formData: FormData }>({
      query: ({ cognitoId, formData }) => ({
        url: `/managers/${cognitoId}/agency-logo`,
        method: "POST",
        body: formData,
      }),
      invalidatesTags: (result) => [{ type: "Managers", id: result?.id }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Agency logo updated!",
          error: "Failed to upload agency logo.",
        });
      },
    }),

    createProperty: build.mutation<Property, FormData>({
      query: (newProperty) => ({
        url: `properties`,
        method: "POST",
        body: newProperty
      }),
      invalidatesTags: (result) => [
        { type: 'Properties', id: "LIST" },
        { type: 'Managers', id: result?.manager.id },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Property created successfully!",
          error: "Failed to create property."
        });
      }
    }),

    // LEASE RELATED ENDPOINTS
    getLeases: build.query<Lease[], number>({
      query: () => "leases",
      providesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to fetch leases."
        });
      }
    }),
    
    getPropertyLeases: build.query<Lease[], number>({
      query: (propertyId) => `properties/${propertyId}/leases`,
      providesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to fetch property leases."
        });
      }
    }),
    
    getPayments: build.query<Payment[], number>({
      query: (leaseId) => `leases/${leaseId}/payments`,
      providesTags: ["Payments"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to fetch payment info."
        });
      }
    }),

    // Payments across ALL of a property's leases. Use this on the manager
    // property-tenants view: it returns [] (not a 404) when the property has no
    // leases yet, so an empty property renders a clean empty state instead of a
    // "server error". (getPayments above is keyed by leaseId, not propertyId.)
    getPropertyPayments: build.query<Payment[], number>({
      query: (propertyId) => `properties/${propertyId}/payments`,
      providesTags: ["Payments"],
    }),

    // Application RELATED ENDPOINTS
    getApplications: build.query<
      Application[],
      { userId?: string; userType?: string }
    >({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params.userId) {
          queryParams.append("userId", params.userId.toString());
        }
        if (params.userType) {
          queryParams.append("userType", params.userType);
        }
        return `applications?${queryParams.toString()}`;
      },
      providesTags: ["Applications"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to fetch applications."
        });
      }
    }),

    updateApplicationStatus: build.mutation<
      Application & { lease?: Lease },
      { id: number; status: string; rejectionReason?: string }
    >({
      query: ({ id, status, rejectionReason }) => ({
        url: `applications/${id}/status`,
        method: "PUT",
        body: { status, rejectionReason }
      }),
      invalidatesTags: ["Applications", "Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Application status updated successfully!",
          error: "Failed to update application status."
        });
      }
    }),

    createApplication: build.mutation<Application, Partial<Application>>({
      query: (body) => ({
        url: `applications`,
        method: "POST",
        body: body
      }),
      invalidatesTags: ["Applications"],
      async onQueryStarted(_, { queryFulfilled }) {
        try {
          await queryFulfilled;
          toast.success("Application submitted successfully!");
        } catch (err: any) {
          const serverMessage = err?.error?.data?.message;
          toast.error(serverMessage || "Failed to submit application.");
        }
      },
    }),

    updateApplication: build.mutation<Application, { id: number } & Partial<Application>>({
      query: ({ id, ...body }) => ({
        url: `applications/${id}`,
        method: "PUT",
        body
      }),
      invalidatesTags: ["Applications"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Application updated successfully!",
          error: "Failed to update application."
        });
      }
    }),

    resubmitApplication: build.mutation<
      Application,
      { id: number } & Partial<Application>
    >({
      query: ({ id, ...body }) => ({
        url: `applications/${id}/resubmit`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Applications"],
    }),

    withdrawApplication: build.mutation<{ message: string }, number>({
      query: (id) => ({
        url: `applications/${id}`,
        method: "DELETE"
      }),
      invalidatesTags: ["Applications"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Application withdrawn.",
          error: "Failed to withdraw application."
        });
      }
    }),

    // Profile Image Upload
    uploadProfileImage: build.mutation<Tenant | Manager, { cognitoId: string; userType: string; file: FormData }>({
      query: ({ cognitoId, userType, file }) => {
        const prefix = userType === "manager" ? "managers" : userType === "landlord" ? "landlords" : "tenants";
        return {
          url: `${prefix}/${cognitoId}/profile-image`,
          method: "POST",
          body: file,
        };
      },
      invalidatesTags: ["Tenants", "Managers", "Landlords"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Profile image updated!",
          error: "Failed to upload profile image."
        });
      }
    }),

    updateProperty: build.mutation<Property, { id: number } & Partial<Property>>({
      query: ({ id, ...body }) => ({
        url: `properties/${id}`,
        method: "PUT",
        body
      }),
      invalidatesTags: (result, _error, { id }) => [
        { type: "Properties", id },
        { type: "PropertyDetails", id },
        { type: "Properties", id: "LIST" },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Property updated successfully!",
          error: "Failed to update property."
        });
      }
    }),

    getLeaseClauses: build.query<LeaseClauseCatalog, number>({
      query: (id) => `properties/${id}/lease-clauses`,
      providesTags: (_r, _e, id) => [{ type: "PropertyDetails", id }],
    }),

    updateLeaseClauses: build.mutation<
      LeaseClauseCatalog,
      { id: number; customLeaseClauses: { category: string; text: string }[]; excludedClauseKeys: string[] }
    >({
      query: ({ id, ...body }) => ({
        url: `properties/${id}/lease-clauses`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "PropertyDetails", id }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Tenancy agreement clauses updated!",
          error: "Failed to update clauses.",
        });
      },
    }),

    // ─── OPS CONSOLE (PropertyOps) ───
    getOpsSummary: build.query<any, void>({
      query: () => "ops/summary",
      providesTags: ["Applications"],
    }),
    getOpsLandlords: build.query<OpsPaginated, OpsListArgs | void>({
      query: (args) => `ops/landlords${opsQs(args || {})}`,
      providesTags: ["Landlords"],
    }),
    getOpsLandlord: build.query<any, string>({
      query: (cognitoId) => `ops/landlords/${cognitoId}`,
      providesTags: ["Landlords"],
    }),
    getOpsAgents: build.query<
      { data: { id: number; name: string; email: string; role: string; assignedLandlords: number }[] },
      void
    >({
      query: () => "ops/agents",
      providesTags: ["Admins"],
    }),
    assignOpsLandlord: build.mutation<any, { cognitoId: string; opsAgentId: number | null | "auto" }>({
      query: ({ cognitoId, opsAgentId }) => ({
        url: `ops/landlords/${cognitoId}/assignment`,
        method: "PUT",
        body: { opsAgentId },
      }),
      invalidatesTags: ["Landlords", "Admins"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Landlord assignment updated.",
          error: "Failed to update assignment.",
        });
      },
    }),
    getOpsProperties: build.query<OpsPaginated, OpsListArgs | void>({
      query: (args) => `ops/properties${opsQs(args || {})}`,
      providesTags: ["Properties"],
    }),
    getOpsProperty: build.query<any, number>({
      query: (id) => `ops/properties/${id}`,
      providesTags: (_r, _e, id) => [{ type: "PropertyDetails", id }],
    }),
    getOpsApplications: build.query<OpsPaginated, OpsListArgs | void>({
      query: (args) => `ops/applications${opsQs(args || {})}`,
      providesTags: ["Applications"],
    }),
    getOpsLeases: build.query<OpsPaginated, OpsListArgs | void>({
      query: (args) => `ops/leases${opsQs(args || {})}`,
      providesTags: ["Leases"],
    }),
    opsCountersignLease: build.mutation<any, number>({
      query: (id) => ({ url: `ops/leases/${id}/countersign`, method: "POST" }),
      invalidatesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Lease countersigned and activated.",
          error: "Failed to countersign lease.",
        });
      },
    }),
    // Lease lifecycle through the per-agent-scoped /ops endpoints (an ops agent
    // can only act within their assigned book). Mirrors the manager mutations
    // but hits /ops/leases/* instead of /leases/*.
    opsReviewLeaseTermination: build.mutation<any, { id: number; action: "approve" | "reject"; note?: string }>({
      query: ({ id, ...body }) => ({ url: `ops/leases/${id}/terminate-review`, method: "PUT", body }),
      invalidatesTags: ["Leases", "Properties", "Escrow"],
      async onQueryStarted({ action }, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: action === "approve" ? "Lease terminated." : "Termination request rejected.",
          error: "Failed to review termination.",
        });
      },
    }),
    opsReleaseLeaseUnit: build.mutation<any, { id: number; unitId: number }>({
      query: ({ id, unitId }) => ({ url: `ops/leases/${id}/release-unit`, method: "POST", body: { unitId } }),
      invalidatesTags: ["Leases", "Properties", "Escrow", "Payments"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Unit released — lease updated.",
          error: "Failed to release unit.",
        });
      },
    }),
    getOpsMaintenance: build.query<OpsPaginated, OpsListArgs | void>({
      query: (args) => `ops/maintenance${opsQs(args || {})}`,
      providesTags: ["Maintenance"],
    }),
    opsUpdateMaintenance: build.mutation<any, { id: number; status?: string; estimatedCost?: number }>({
      query: ({ id, ...body }) => ({ url: `ops/maintenance/${id}`, method: "PUT", body }),
      invalidatesTags: ["Maintenance"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Maintenance updated.", error: "Failed to update." });
      },
    }),
    getOpsRenewals: build.query<OpsPaginated, OpsListArgs | void>({
      query: (args) => `ops/renewals${opsQs(args || {})}`,
      providesTags: ["Leases"],
    }),
    opsProcessRenewal: build.mutation<
      any,
      { id: number; action: "approve" | "reject"; newRent?: number; durationMonths?: number }
    >({
      query: ({ id, ...body }) => ({ url: `ops/renewals/${id}`, method: "PUT", body }),
      invalidatesTags: ["Leases"],
      async onQueryStarted({ action }, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: action === "approve" ? "Renewal approved — new lease created." : "Renewal rejected.",
          error: "Failed to process renewal.",
        });
      },
    }),
    getOpsBookings: build.query<OpsPaginated, OpsListArgs | void>({
      query: (args) => `ops/bookings${opsQs(args || {})}`,
      providesTags: ["Bookings"],
    }),
    opsConfirmBooking: build.mutation<any, number>({
      query: (id) => ({ url: `ops/bookings/${id}/confirm`, method: "POST" }),
      invalidatesTags: ["Bookings"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Booking confirmed.", error: "Failed to confirm." });
      },
    }),
    // Global jump search for the ops command bar (⌘K). Scoped server-side.
    getOpsSearch: build.query<OpsSearchResults, string>({
      query: (q) => `ops/search?q=${encodeURIComponent(q)}`,
    }),
    // Bulk countersign TenantSigned leases; returns per-id succeeded/failed.
    opsBulkCountersign: build.mutation<OpsBulkResult, number[]>({
      query: (ids) => ({ url: "ops/leases/bulk-countersign", method: "POST", body: { ids } }),
      invalidatesTags: ["Leases", "Applications"],
    }),
    // Bulk approve/reject pending renewals; returns per-id succeeded/failed.
    opsBulkProcessRenewals: build.mutation<
      OpsBulkResult,
      { ids: number[]; action: "approve" | "reject" }
    >({
      query: (body) => ({ url: "ops/renewals/bulk", method: "POST", body }),
      invalidatesTags: ["Leases"],
    }),

    // Ops team oversight (SuperAdmin/Admin): per-agent book + revenue + activity
    getOpsAgentsOverview: build.query<{ days: number; agents: any[] }, { days?: number } | void>({
      query: (args) => `admin/ops-agents?days=${args?.days ?? 30}`,
    }),

    getOpsAgentDetail: build.query<any, { id: number; days?: number }>({
      query: ({ id, days }) => `admin/ops-agents/${id}?days=${days ?? 30}`,
    }),

    // ─── ADMIN ENDPOINTS ───
    getAdminAnalytics: build.query<any, void>({
      query: () => "admin/analytics/overview",
      providesTags: ["AdminAnalytics"],
    }),

    getAdminListings: build.query<any, { status?: string; page?: number; search?: string }>({
      query: ({ status = "all", page = 1, search }) => {
        const params = new URLSearchParams();
        params.set("status", status);
        params.set("page", String(page));
        params.set("limit", "20");
        if (search) params.set("search", search);
        return `admin/listings?${params.toString()}`;
      },
      providesTags: ["AdminListings"],
    }),

    getAdminPendingListings: build.query<Property[], void>({
      query: () => "admin/listings/pending",
      providesTags: ["AdminListings"],
    }),

    getFlaggedListings: build.query<any[], { minScore?: number }>({
      query: ({ minScore = 30 }) => `admin/listings/flagged?minScore=${minScore}`,
      providesTags: ["AdminListings"],
    }),

    approveListingMutation: build.mutation<Property, number>({
      query: (id) => ({
        url: `admin/listings/${id}/approve`,
        method: "PUT",
      }),
      invalidatesTags: ["AdminListings", "AdminAnalytics", "Properties"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Listing approved!",
          error: "Failed to approve listing.",
        });
      },
    }),

    rejectListingMutation: build.mutation<Property, { id: number; reason: string }>({
      query: ({ id, reason }) => ({
        url: `admin/listings/${id}/reject`,
        method: "PUT",
        body: { reason },
      }),
      invalidatesTags: ["AdminListings", "AdminAnalytics"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Listing rejected.",
          error: "Failed to reject listing.",
        });
      },
    }),

    suspendListingMutation: build.mutation<Property, { id: number; reason: string }>({
      query: ({ id, reason }) => ({
        url: `admin/listings/${id}/suspend`,
        method: "PUT",
        body: { reason },
      }),
      invalidatesTags: ["AdminListings", "AdminAnalytics"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Listing suspended.",
          error: "Failed to suspend listing.",
        });
      },
    }),

    setListingVerified: build.mutation<Property, { id: number; verified: boolean }>({
      query: ({ id, verified }) => ({
        url: `admin/listings/${id}/verify`,
        method: "PUT",
        body: { verified },
      }),
      invalidatesTags: ["AdminListings", "Properties"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Verification updated.",
          error: "Failed to update verification.",
        });
      },
    }),

    getAdminUsers: build.query<any, { type?: string; search?: string; page?: number }>({
      query: ({ type, search, page = 1 }) => {
        const params = new URLSearchParams();
        if (type) params.set("type", type);
        if (search) params.set("search", search);
        params.set("page", String(page));
        return `admin/users?${params.toString()}`;
      },
      providesTags: ["AdminUsers"],
    }),

    getAdminReports: build.query<any, { status?: string; page?: number }>({
      query: ({ status = "all", page = 1 }) =>
        `admin/reports?status=${status}&page=${page}`,
      providesTags: ["AdminReports"],
    }),

    resolveReportMutation: build.mutation<any, { id: number; resolution: string }>({
      query: ({ id, resolution }) => ({
        url: `admin/reports/${id}/resolve`,
        method: "PUT",
        body: { resolution },
      }),
      invalidatesTags: ["AdminReports", "AdminAnalytics"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Report resolved.",
          error: "Failed to resolve report.",
        });
      },
    }),

    createReport: build.mutation<any, { category: string; description: string; propertyId?: number; reportedUserId?: string }>({
      query: (body) => ({
        url: "reports",
        method: "POST",
        body,
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Report submitted. Thank you for helping keep our platform safe.",
          error: "Failed to submit report.",
        });
      },
    }),

    // ─── USER VERIFICATION ───
    getPendingVerifications: build.query<any, void>({
      query: () => "admin/users/pending-verifications",
      providesTags: ["AdminUsers"],
    }),

    verifyUserMutation: build.mutation<any, { cognitoId: string; userType: string; action: "verify" | "unverify"; note?: string }>({
      query: ({ cognitoId, ...body }) => ({
        url: `admin/users/${cognitoId}/verify`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["AdminUsers", "AdminAnalytics"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "User verification updated.",
          error: "Failed to update verification.",
        });
      },
    }),

    batchVerifyUsers: build.mutation<
      { results: Array<{ cognitoId: string; success: boolean; error?: string }>; successCount: number; failCount: number },
      { users: Array<{ cognitoId: string; userType: string }>; action: "verify" | "unverify"; note?: string }
    >({
      query: (body) => ({
        url: "admin/users/batch-verify",
        method: "PUT",
        body,
      }),
      invalidatesTags: ["AdminUsers", "AdminAnalytics"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Batch verification complete.",
          error: "Failed to process batch verification.",
        });
      },
    }),

    // ─── APPEAL ENDPOINTS ───
    submitAppeal: build.mutation<any, { reason: string; documentUrls?: string[] }>({
      query: (body) => ({
        url: "appeals",
        method: "POST",
        body,
      }),
      invalidatesTags: ["AuthUser"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Appeal submitted. We'll review it shortly.",
          error: "Failed to submit appeal.",
        });
      },
    }),

    getMyAppeal: build.query<any, void>({
      query: () => "appeals/my-appeal",
      providesTags: ["AuthUser"],
    }),

    getPendingAppeals: build.query<any[], void>({
      query: () => "appeals/pending",
      providesTags: ["AdminUsers"],
    }),

    reviewAppeal: build.mutation<any, { id: number; action: "approve" | "reject"; note?: string }>({
      query: ({ id, ...body }) => ({
        url: `appeals/${id}/review`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["AdminUsers", "AdminAnalytics"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Appeal reviewed.",
          error: "Failed to review appeal.",
        });
      },
    }),

    getSmileVerificationToken: build.mutation<
      { token: string; partnerId: string; environment: string; attemptsRemaining?: number },
      { userType: string }
    >({
      query: (body) => ({
        url: "verification/token",
        method: "POST",
        body,
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to start verification. Please try again.",
        });
      },
    }),

    submitVerificationDoc: build.mutation<any, { cognitoId: string; userType: string; file: FormData }>({
      query: ({ cognitoId, userType, file }) => {
        const prefix = userType === "tenant" ? "tenants" : userType === "landlord" ? "landlords" : "managers";
        return {
          url: `${prefix}/${cognitoId}/verification-doc`,
          method: "POST",
          body: file,
        };
      },
      invalidatesTags: ["AuthUser"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Verification document submitted. We'll review it shortly.",
          error: "Failed to submit verification document.",
        });
      },
    }),

    uploadSignature: build.mutation<{ signatureUrl: string }, { cognitoId: string; userType: string; file: FormData }>({
      query: ({ cognitoId, userType, file }) => {
        const prefix =
          userType === "manager" ? "managers" :
          userType === "landlord" ? "landlords" :
          "tenants";
        return {
          url: `${prefix}/${cognitoId}/signature`,
          method: "POST",
          body: file,
        };
      },
      invalidatesTags: ["Tenants", "Managers"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Signature saved!",
          error: "Failed to save signature.",
        });
      },
    }),

    getSignature: build.query<{ signatureUrl: string | null }, { cognitoId: string; userType: string }>({
      query: ({ cognitoId, userType }) => {
        const prefix =
          userType === "manager" ? "managers" :
          userType === "landlord" ? "landlords" :
          "tenants";
        return `${prefix}/${cognitoId}/signature`;
      },
      providesTags: ["Tenants", "Managers"],
    }),

    // ─── REVIEW ENDPOINTS ───
    getPropertyReviews: build.query<any[], number>({
      query: (propertyId) => `reviews/property/${propertyId}`,
      providesTags: (result, _error, propertyId) => [
        { type: "Reviews", id: propertyId },
      ],
    }),

    createReview: build.mutation<any, { propertyId: number; rating: number; comment?: string }>({
      query: ({ propertyId, ...body }) => ({
        url: `reviews/property/${propertyId}`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, _error, { propertyId }) => [
        { type: "Reviews", id: propertyId },
        { type: "PropertyDetails", id: propertyId },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Review submitted!",
          error: "Failed to submit review.",
        });
      },
    }),

    deleteReview: build.mutation<{ message: string }, { id: number; propertyId: number }>({
      query: ({ id }) => ({
        url: `reviews/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { propertyId }) => [
        { type: "Reviews", id: propertyId },
        { type: "PropertyDetails", id: propertyId },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Review deleted.",
          error: "Failed to delete review.",
        });
      },
    }),

    // ─── PROPERTY VERIFICATION ───
    submitForReview: build.mutation<Property, number>({
      query: (id) => ({
        url: `properties/${id}/submit`,
        method: "PUT",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Properties", id },
        { type: "PropertyDetails", id },
        { type: "Properties", id: "LIST" },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Property submitted for review!",
          error: "Failed to submit for review.",
        });
      },
    }),

    uploadDocuments: build.mutation<Property, { id: number; files: FormData }>({
      query: ({ id, files }) => ({
        url: `properties/${id}/documents`,
        method: "POST",
        body: files,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "PropertyDetails", id },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Documents uploaded!",
          error: "Failed to upload documents.",
        });
      },
    }),

    // ─── PAYSTACK PAYMENT ENDPOINTS ───
    initiatePayment: build.mutation<{ authorization_url: string; reference: string }, number>({
      query: (paymentId) => ({
        url: `payments/${paymentId}/pay`,
        method: "POST",
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to initiate payment.",
        });
      },
    }),

    verifyPayment: build.query<{ status: string; message: string }, string>({
      query: (reference) => `payments/verify?reference=${reference}`,
      providesTags: ["Payments"],
    }),

    // ─── MESSAGING ENDPOINTS ───
    getConversations: build.query<any[], void>({
      query: () => "messages/conversations",
      providesTags: ["Conversations"],
    }),

    getConversationMessages: build.query<any[], number>({
      query: (conversationId) => `messages/conversations/${conversationId}`,
      providesTags: (_result, _error, id) => [{ type: "Messages", id }],
    }),

    sendMessage: build.mutation<any, { receiverCognitoId: string; content: string; propertyId?: number }>({
      query: (body) => ({
        url: "messages/send",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Conversations", "Messages"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to send message.",
        });
      },
    }),

    startPropertyConversation: build.mutation<{ conversationId: number }, { propertyId: number }>({
      query: (body) => ({
        url: "messages/start",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Conversations"],
    }),

    getUnreadCount: build.query<{ unreadCount: number }, void>({
      query: () => "messages/unread",
      providesTags: ["Messages"],
    }),

    // ─── NOTIFICATION ENDPOINTS ───
    getNotifications: build.query<any, { page?: number }>({
      query: ({ page = 1 }) => `notifications?page=${page}`,
      providesTags: ["Notifications"],
    }),

    getUnreadNotificationCount: build.query<{ unreadCount: number }, void>({
      query: () => "notifications/unread-count",
      providesTags: ["Notifications"],
    }),

    markNotificationRead: build.mutation<any, number>({
      query: (id) => ({
        url: `notifications/${id}/read`,
        method: "PUT",
      }),
      invalidatesTags: ["Notifications"],
    }),

    markAllNotificationsRead: build.mutation<any, void>({
      query: () => ({
        url: "notifications/read-all",
        method: "PUT",
      }),
      invalidatesTags: ["Notifications"],
    }),

    // ─── AI ENDPOINTS ───
    generateDescription: build.mutation<{ description: string }, Record<string, any>>({
      query: (body) => ({
        url: "ai/generate-description",
        method: "POST",
        body,
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to generate description.",
        });
      },
    }),

    suggestPrice: build.mutation<{ low: number; mid: number; high: number; reasoning: string }, Record<string, any>>({
      query: (body) => ({
        url: "ai/suggest-price",
        method: "POST",
        body,
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to suggest price.",
        });
      },
    }),

    parseSearchQuery: build.mutation<Record<string, any>, { query: string }>({
      query: (body) => ({
        url: "ai/parse-search",
        method: "POST",
        body,
      }),
    }),

    // ─── LEASE RENEWAL ENDPOINTS ───
    requestLeaseRenewal: build.mutation<any, { id: number; note?: string; requestedTermMonths?: number }>({
      query: ({ id, note, requestedTermMonths }) => ({
        url: `leases/${id}/renew`,
        method: "POST",
        body: { note, requestedTermMonths },
      }),
      invalidatesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Renewal requested!", error: "Failed to request renewal." });
      },
    }),

    processLeaseRenewal: build.mutation<any, { id: number; action: string; newRent?: number; durationMonths?: number }>({
      query: ({ id, ...body }) => ({ url: `leases/${id}/renewal`, method: "PUT", body }),
      invalidatesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Renewal processed!", error: "Failed to process renewal." });
      },
    }),

    getRenewalRequests: build.query<any[], void>({
      query: () => "leases/renewal-requests",
      providesTags: ["Leases"],
    }),

    // ─── MAINTENANCE ENDPOINTS ───
    getMyMaintenanceRequests: build.query<any[], void>({
      query: () => "maintenance/my-requests",
      providesTags: ["Maintenance"],
    }),

    getManagerMaintenanceRequests: build.query<any[], void>({
      query: () => "maintenance/manager-requests",
      providesTags: ["Maintenance"],
    }),

    getTenantLeases: build.query<any[], void>({
      query: () => "leases/my-leases",
      providesTags: ["Leases"],
    }),

    acceptLease: build.mutation<any, number>({
      query: (id) => ({ url: `leases/${id}/accept`, method: "POST" }),
      invalidatesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Lease accepted successfully!", error: "Failed to accept lease." });
      },
    }),

    counterSignLease: build.mutation<any, number>({
      query: (id) => ({ url: `leases/${id}/countersign`, method: "POST" }),
      invalidatesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Lease co-signed and activated!", error: "Failed to co-sign lease." });
      },
    }),

    // ─── LEASE TERMINATION ───
    requestLeaseTermination: build.mutation<any, { id: number; reason?: string; effectiveDate?: string }>({
      query: ({ id, ...body }) => ({ url: `leases/${id}/terminate-request`, method: "POST", body }),
      invalidatesTags: ["Leases"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Termination requested — your manager will review it.",
          error: "Failed to request termination.",
        });
      },
    }),

    reviewLeaseTermination: build.mutation<any, { id: number; action: "approve" | "reject"; note?: string }>({
      query: ({ id, ...body }) => ({ url: `leases/${id}/terminate-review`, method: "PUT", body }),
      invalidatesTags: ["Leases", "Properties"],
      async onQueryStarted({ action }, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: action === "approve" ? "Lease terminated." : "Termination request rejected.",
          error: "Failed to review termination.",
        });
      },
    }),

    releaseLeaseUnit: build.mutation<any, { id: number; unitId: number }>({
      query: ({ id, unitId }) => ({ url: `leases/${id}/release-unit`, method: "POST", body: { unitId } }),
      invalidatesTags: ["Leases", "Properties"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Unit released — lease updated.",
          error: "Failed to release unit.",
        });
      },
    }),

    createMaintenanceRequest: build.mutation<any, FormData>({
      query: (body) => ({ url: "maintenance", method: "POST", body }),
      invalidatesTags: ["Maintenance"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Maintenance request submitted!", error: "Failed to submit request." });
      },
    }),

    updateMaintenanceStatus: build.mutation<any, { id: number; status: string; estimatedCost?: number }>({
      query: ({ id, ...body }) => ({ url: `maintenance/${id}`, method: "PUT", body }),
      invalidatesTags: ["Maintenance"],
    }),

    // ─── SAVED SEARCHES ───
    getSavedSearches: build.query<any[], void>({
      query: () => "saved-searches",
      providesTags: ["SavedSearches"],
    }),

    createSavedSearch: build.mutation<any, { name: string; filters: Record<string, any>; isAlertEnabled?: boolean }>({
      query: (body) => ({ url: "saved-searches", method: "POST", body }),
      invalidatesTags: ["SavedSearches"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { success: "Search saved!", error: "Failed to save search." });
      },
    }),

    deleteSavedSearch: build.mutation<any, number>({
      query: (id) => ({ url: `saved-searches/${id}`, method: "DELETE" }),
      invalidatesTags: ["SavedSearches"],
    }),

    // ─── APPLICATION FEE ENDPOINTS ───
    payApplicationFee: build.mutation<{ authorization_url: string; reference: string }, number>({
      query: (applicationId) => ({
        url: `applications/${applicationId}/pay-fee`,
        method: "POST",
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to initiate fee payment.",
        });
      },
    }),

    verifyApplicationFee: build.query<{ message: string; leaseId: number }, string>({
      query: (reference) => `applications/verify-fee?reference=${reference}`,
      providesTags: ["Applications", "Leases"],
    }),

    deleteProperty: build.mutation<{ message: string }, number>({
      query: (id) => ({
        url: `properties/${id}`,
        method: "DELETE"
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Properties", id },
        { type: "Properties", id: "LIST" },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Property removed successfully!",
          error: "Failed to delete property."
        });
      }
    }),

    // ─── LANDING PAGE ENDPOINTS ───
    getFeaturedProperties: build.query<Property[], void>({
      query: () => "properties/featured?limit=8",
      providesTags: [{ type: "Properties", id: "FEATURED" }],
    }),

    getCityStats: build.query<{ city: string; count: number }[], void>({
      query: () => "properties/city-stats",
    }),

    // ─── MARKET DATA ENDPOINTS ───
    getMarketData: build.query<any, { neighborhood?: string; propertyType?: string; beds?: string }>({
      query: (params) => {
        const qp = new URLSearchParams();
        if (params.neighborhood) qp.set("neighborhood", params.neighborhood);
        if (params.propertyType) qp.set("propertyType", params.propertyType);
        if (params.beds) qp.set("beds", params.beds);
        return `analytics/market-data?${qp.toString()}`;
      },
    }),

    getNeighborhoodGuide: build.query<any, string>({
      query: (neighborhood) => `analytics/neighborhood-guide/${encodeURIComponent(neighborhood)}`,
    }),

    getAgentDirectory: build.query<any[], { search?: string; verified?: string }>({
      query: (params) => {
        const qp = new URLSearchParams();
        if (params.search) qp.set("search", params.search);
        if (params.verified) qp.set("verified", params.verified);
        return `analytics/agents?${qp.toString()}`;
      },
    }),

    getAgentProfile: build.query<{ agent: any; properties: Property[] }, string>({
      query: (cognitoId) => `analytics/agents/${encodeURIComponent(cognitoId)}`,
    }),

    // ─── FEATURED LISTING ENDPOINTS ───
    promoteProperty: build.mutation<Property, { id: number; duration: number }>({
      query: ({ id, duration }) => ({
        url: `properties/${id}/promote`,
        method: "POST",
        body: { duration },
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Properties", id },
        { type: "PropertyDetails", id },
        { type: "Properties", id: "LIST" },
        "Subscriptions",
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Property promoted!",
          error: "Failed to promote property.",
        });
      },
    }),

    // ─── SUBSCRIPTION ENDPOINTS ───
    getSubscriptionPlans: build.query<any[], void>({
      query: () => "subscriptions/plans",
    }),

    getMySubscription: build.query<any, void>({
      query: () => "subscriptions/my",
      providesTags: ["Subscriptions"],
    }),

    verifySubscription: build.mutation<{ message: string; subscription: any }, string>({
      query: (reference) => ({
        url: `subscriptions/verify?reference=${reference}`,
        method: "GET",
      }),
      invalidatesTags: ["Subscriptions"],
    }),

    subscribe: build.mutation<{ authorization_url: string; reference: string }, { plan: string }>({
      query: (body) => ({
        url: "subscriptions/subscribe",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Subscriptions"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to initiate subscription.",
        });
      },
    }),

    cancelSubscription: build.mutation<{ message: string }, void>({
      query: () => ({
        url: "subscriptions/cancel",
        method: "POST",
      }),
      invalidatesTags: ["Subscriptions"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Subscription cancelled.",
          error: "Failed to cancel subscription.",
        });
      },
    }),

    getSubscriptionAnalytics: build.query<any, void>({
      query: () => "subscriptions/admin/analytics",
      providesTags: ["Subscriptions"],
    }),

    adminUpdateSubscription: build.mutation<any, { managerCognitoId: string; plan: string; status?: string }>({
      query: ({ managerCognitoId, ...body }) => ({
        url: `subscriptions/admin/${managerCognitoId}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Subscriptions", "AdminUsers"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Subscription updated.",
          error: "Failed to update subscription.",
        });
      },
    }),

    // ─── LANDLORD SUBSCRIPTION ENDPOINTS ───
    getLandlordSubscriptionPlans: build.query<any[], void>({
      query: () => "landlord-subscriptions/plans",
    }),

    getMyLandlordSubscription: build.query<any, void>({
      query: () => "landlord-subscriptions/my",
      providesTags: ["LandlordSubscriptions"],
    }),

    landlordSubscribe: build.mutation<{ authorization_url: string; reference: string }, { plan: string }>({
      query: (body) => ({
        url: "landlord-subscriptions/subscribe",
        method: "POST",
        body,
      }),
      invalidatesTags: ["LandlordSubscriptions"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          error: "Failed to initiate subscription.",
        });
      },
    }),

    verifyLandlordSubscription: build.mutation<{ message: string; subscription: any }, string>({
      query: (reference) => ({
        url: `landlord-subscriptions/verify?reference=${reference}`,
        method: "GET",
      }),
      invalidatesTags: ["LandlordSubscriptions"],
    }),

    cancelLandlordSubscription: build.mutation<{ message: string }, void>({
      query: () => ({
        url: "landlord-subscriptions/cancel",
        method: "POST",
      }),
      invalidatesTags: ["LandlordSubscriptions"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Subscription cancelled.",
          error: "Failed to cancel subscription.",
        });
      },
    }),

    adminUpdateLandlordSubscription: build.mutation<any, { landlordCognitoId: string; plan: string; status?: string }>({
      query: ({ landlordCognitoId, ...body }) => ({
        url: `landlord-subscriptions/admin/${landlordCognitoId}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["LandlordSubscriptions"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Landlord subscription updated.",
          error: "Failed to update subscription.",
        });
      },
    }),

    getLandlordSubscriptionAnalytics: build.query<any, void>({
      query: () => "landlord-subscriptions/admin/analytics",
      providesTags: ["LandlordSubscriptions"],
    }),

    // ─── BOOKING ENDPOINTS ───
    getMyBookings: build.query<any[], { status?: string }>({
      query: ({ status }) => {
        const params = status ? `?status=${status}` : "";
        return `bookings/my${params}`;
      },
      providesTags: ["Bookings"],
    }),

    getManagerBookings: build.query<any[], { status?: string }>({
      query: ({ status }) => {
        const params = status ? `?status=${status}` : "";
        return `bookings/manager${params}`;
      },
      providesTags: ["Bookings"],
    }),

    getPropertyBookings: build.query<any[], number>({
      query: (propertyId) => `bookings/property/${propertyId}`,
      providesTags: ["Bookings"],
    }),

    checkAvailability: build.query<
      { available: boolean; totalUnits: number; bookedUnits: number; availableUnits: number },
      { propertyId: number; checkIn: string; checkOut: string; units?: number }
    >({
      query: ({ propertyId, checkIn, checkOut, units = 1 }) =>
        `bookings/availability/${propertyId}?checkIn=${checkIn}&checkOut=${checkOut}&units=${units}`,
    }),

    createBooking: build.mutation<any, {
      propertyId: number;
      checkIn: string;
      checkOut: string;
      guests: number;
      unitsBooked?: number;
    }>({
      query: (body) => ({
        url: "bookings",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Bookings"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Booking submitted!",
          error: "Failed to create booking.",
        });
      },
    }),

    initiateBookingPayment: build.mutation<{ authorization_url: string; reference: string }, number>({
      query: (id) => ({
        url: `bookings/${id}/pay`,
        method: "POST",
      }),
    }),

    verifyBookingPayment: build.query<{ message: string; bookingId: number }, string>({
      query: (reference) => `bookings/verify?reference=${reference}`,
      providesTags: ["Bookings"],
    }),

    confirmBooking: build.mutation<any, number>({
      query: (id) => ({
        url: `bookings/${id}/confirm`,
        method: "PUT",
      }),
      invalidatesTags: ["Bookings"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Booking confirmed!",
          error: "Failed to confirm booking.",
        });
      },
    }),

    cancelBooking: build.mutation<any, { id: number; reason?: string }>({
      query: ({ id, reason }) => ({
        url: `bookings/${id}/cancel`,
        method: "PUT",
        body: { reason },
      }),
      invalidatesTags: ["Bookings"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Booking cancelled.",
          error: "Failed to cancel booking.",
        });
      },
    }),

    // ─── REFUND ENDPOINTS ───
    requestRefund: build.mutation<any, {
      leaseId?: number;
      bookingId?: number;
      paymentId?: number;
      reason?: string;
      notes?: string;
    }>({
      query: (body) => ({
        url: "refunds",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Refunds"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Refund request submitted.",
          error: "Failed to request refund.",
        });
      },
    }),

    getMyRefunds: build.query<any[], void>({
      query: () => "refunds/my",
      providesTags: ["Refunds"],
    }),

    getAdminRefunds: build.query<any[], { status?: string }>({
      query: ({ status }) => {
        const params = status ? `?status=${status}` : "";
        return `refunds${params}`;
      },
      providesTags: ["Refunds"],
    }),

    reviewRefund: build.mutation<any, { id: number; action: "approve" | "reject"; notes?: string; adjustedAmount?: number }>({
      query: ({ id, ...body }) => ({
        url: `refunds/${id}/review`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Refunds"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Refund reviewed.",
          error: "Failed to review refund.",
        });
      },
    }),

    processRefund: build.mutation<any, { id: number; paystackRefundRef?: string }>({
      query: ({ id, ...body }) => ({
        url: `refunds/${id}/process`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Refunds"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Refund processed.",
          error: "Failed to process refund.",
        });
      },
    }),

    // ─── LANDLORD ENDPOINTS ───
    searchManagers: build.query<any[], string>({
      query: (q) => `managers/search?q=${encodeURIComponent(q)}`,
    }),

    getLandlord: build.query<any, string>({
      query: (cognitoId) => `landlords/${cognitoId}`,
      providesTags: ["Landlords"],
    }),

    createLandlord: build.mutation<any, { cognitoId: string; name: string; email: string; phoneNumber: string }>({
      query: (body) => ({
        url: "landlords",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Landlords"],
    }),

    updateLandlord: build.mutation<any, { cognitoId: string } & Record<string, any>>({
      query: ({ cognitoId, ...body }) => ({
        url: `landlords/${cognitoId}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Landlords"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Profile updated!",
          error: "Failed to update profile.",
        });
      },
    }),

    getLandlordProperties: build.query<any[], string>({
      query: (cognitoId) => `landlords/${cognitoId}/properties`,
      providesTags: ["Properties"],
    }),

    getLandlordPropertyOverview: build.query<any, { cognitoId: string; propertyId: number }>({
      query: ({ cognitoId, propertyId }) => `landlords/${cognitoId}/properties/${propertyId}`,
      providesTags: (_r, _e, { propertyId }) => [{ type: "PropertyDetails", id: propertyId }],
    }),

    assignAgent: build.mutation<any, { propertyId: number; managerCognitoId: string; agentCommission?: number }>({
      query: (body) => ({
        url: "landlords/assign-agent",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Properties", "Landlords"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Agent assigned!",
          error: "Failed to assign agent.",
        });
      },
    }),

    removeAgent: build.mutation<any, { propertyId: number }>({
      query: (body) => ({
        url: "landlords/remove-agent",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Properties", "Landlords"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Agent removed — property is now self-managed.",
          error: "Failed to remove agent.",
        });
      },
    }),

    getLandlordAnalytics: build.query<any, void>({
      query: () => "landlords/analytics",
      providesTags: ["Properties", "Landlords"],
    }),

    getManagerAnalytics: build.query<any, void>({
      query: () => "managers/analytics",
      providesTags: ["Properties", "Managers"],
    }),

    submitOwnershipVerification: build.mutation<any, FormData>({
      query: (body) => ({
        url: "landlords/ownership-verification",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OwnershipVerifications"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Ownership document submitted!",
          error: "Failed to submit document.",
        });
      },
    }),

    getMyOwnershipVerifications: build.query<any[], void>({
      query: () => "landlords/ownership-verifications/my",
      providesTags: ["OwnershipVerifications"],
    }),

    getAllOwnershipVerifications: build.query<any[], { status?: string }>({
      query: ({ status } = {}) =>
        `landlords/ownership-verifications/all${status ? `?status=${status}` : ""}`,
      providesTags: ["OwnershipVerifications"],
    }),

    reviewOwnershipVerification: build.mutation<any, { id: number; action: string; reviewNotes?: string }>({
      query: ({ id, ...body }) => ({
        url: `landlords/ownership-verifications/${id}/review`,
        method: "PUT",
        body,
      }),
      // Approving clears the property's ownership gate, so refresh listings too.
      invalidatesTags: ["OwnershipVerifications", "Properties", "AdminListings"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Verification reviewed.",
          error: "Failed to review verification.",
        });
      },
    }),

    // Manager / agent ownership (authority-to-let) submissions.
    submitManagerOwnershipDocument: build.mutation<any, FormData>({
      query: (body) => ({
        url: "managers/ownership-document",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OwnershipVerifications", "Properties"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Authority document submitted for review!",
          error: "Failed to submit document.",
        });
      },
    }),

    getMyManagerOwnershipDocuments: build.query<any[], void>({
      query: () => "managers/ownership-documents/my",
      providesTags: ["OwnershipVerifications"],
    }),

    uploadManagementAgreement: build.mutation<any, FormData>({
      query: (body) => ({
        url: "landlords/management-agreement",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Properties"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Agreement uploaded!",
          error: "Failed to upload agreement.",
        });
      },
    }),

    // ─── PAYOUT / PAYMENT INFRASTRUCTURE ENDPOINTS ───
    getBanks: build.query<any[], void>({
      query: () => "payouts/banks",
    }),

    resolveAccount: build.query<any, { accountNumber: string; bankCode: string }>({
      query: ({ accountNumber, bankCode }) =>
        `payouts/resolve-account?accountNumber=${accountNumber}&bankCode=${bankCode}`,
    }),

    savePayoutAccount: build.mutation<any, Record<string, any>>({
      query: (body) => ({
        url: "payouts/account",
        method: "POST",
        body,
      }),
      invalidatesTags: ["PayoutAccounts"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Bank account saved!",
          error: "Failed to save bank account.",
        });
      },
    }),

    getMyPayoutAccount: build.query<any, { userType: string }>({
      query: ({ userType }) => `payouts/account/me?userType=${userType}`,
      providesTags: ["PayoutAccounts"],
    }),

    getEarningsSummary: build.query<any, void>({
      query: () => "payouts/earnings",
      providesTags: ["Payouts"],
    }),

    getMyPayouts: build.query<any[], { status?: string }>({
      query: ({ status } = {}) =>
        `payouts/my${status ? `?status=${status}` : ""}`,
      providesTags: ["Payouts"],
    }),

    getManagedPropertyPayments: build.query<any[], { status?: string; propertyId?: number }>({
      query: ({ status, propertyId } = {}) => {
        const params = new URLSearchParams();
        if (status) params.set("status", status);
        if (propertyId) params.set("propertyId", String(propertyId));
        const qs = params.toString();
        return `payments/managed${qs ? `?${qs}` : ""}`;
      },
      providesTags: ["Payments"],
    }),

    getFinancialActivity: build.query<FinancialActivityEntry[], void>({
      query: () => "payments/activity",
      providesTags: ["Payments", "Payouts", "Invoices"],
    }),

    configurePropertySplit: build.mutation<any, { propertyId: number; havynPercentage?: number; agentPercentage?: number }>({
      query: (body) => ({
        url: "payouts/splits",
        method: "POST",
        body,
      }),
      invalidatesTags: ["PaymentSplits"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Payment split configured!",
          error: "Failed to configure split.",
        });
      },
    }),

    getPropertySplit: build.query<any, number>({
      query: (propertyId) => `payouts/splits/${propertyId}`,
      providesTags: ["PaymentSplits"],
    }),

    generateMoveInInvoice: build.mutation<any, { leaseId: number }>({
      query: (body) => ({
        url: "payouts/invoices",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Invoices"],
    }),

    getMyInvoices: build.query<any[], void>({
      query: () => "payouts/invoices/my",
      providesTags: ["Invoices"],
    }),

    getMoveInInvoice: build.query<any, number>({
      query: (leaseId) => `payouts/invoices/${leaseId}`,
      providesTags: ["Invoices"],
    }),

    payMoveInInvoice: build.mutation<{ authorization_url: string }, number>({
      query: (id) => ({
        url: `payouts/invoices/${id}/pay`,
        method: "POST",
      }),
      invalidatesTags: ["Invoices"],
    }),

    verifyMoveInPayment: build.query<any, string>({
      query: (reference) => `payouts/invoices/verify-movein?reference=${reference}`,
      providesTags: ["Invoices", "Leases"],
    }),

    getEscrowHolds: build.query<any[], { status?: string }>({
      query: ({ status } = {}) =>
        `payouts/escrow${status ? `?status=${status}` : ""}`,
      providesTags: ["Escrow"],
    }),

    releaseDeposit: build.mutation<any, { id: number; releasedAmount?: number; deductionAmount?: number; deductionReason?: string }>({
      query: ({ id, ...body }) => ({
        url: `payouts/escrow/${id}/release`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Escrow"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Deposit released.",
          error: "Failed to release deposit.",
        });
      },
    }),

    triggerPayout: build.mutation<any, number>({
      query: (id) => ({
        url: `payouts/${id}/trigger`,
        method: "POST",
      }),
      invalidatesTags: ["Payouts"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Payout triggered!",
          error: "Failed to trigger payout.",
        });
      },
    }),

    getAllPayouts: build.query<any, { page?: number; status?: string; recipientType?: string; feeType?: string; startDate?: string; endDate?: string }>({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params.page) sp.set("page", String(params.page));
        if (params.status) sp.set("status", params.status);
        if (params.recipientType) sp.set("recipientType", params.recipientType);
        if (params.feeType) sp.set("feeType", params.feeType);
        if (params.startDate) sp.set("startDate", params.startDate);
        if (params.endDate) sp.set("endDate", params.endDate);
        return `payouts/all?${sp.toString()}`;
      },
      providesTags: ["Payouts"],
    }),

    retryPayout: build.mutation<any, number>({
      query: (id) => ({
        url: `payouts/${id}/retry`,
        method: "POST",
      }),
      invalidatesTags: ["Payouts"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Payout retry initiated!",
          error: "Failed to retry payout.",
        });
      },
    }),

    bulkTriggerPayouts: build.mutation<any, { payoutIds?: number[] }>({
      query: (body) => ({
        url: "payouts/bulk-trigger",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Payouts"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Bulk payout trigger completed!",
          error: "Failed to trigger payouts.",
        });
      },
    }),

    getPayoutBreakdown: build.query<any, { period?: string }>({
      query: ({ period }) =>
        `payouts/breakdown${period ? `?period=${period}` : ""}`,
      providesTags: ["Payouts"],
    }),

    // ── Admin Financial ──────────────────────────────────────

    getFinancialOverview: build.query<any, void>({
      query: () => "admin/financial/overview",
      providesTags: ["Payouts", "Payments", "Escrow"],
    }),

    getAdminEscrowHolds: build.query<any, { status?: string; page?: number }>({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params.page) sp.set("page", String(params.page));
        if (params.status) sp.set("status", params.status);
        return `admin/financial/escrow?${sp.toString()}`;
      },
      providesTags: ["Escrow"],
    }),

    getTransactionLog: build.query<any, { type?: string; page?: number; startDate?: string; endDate?: string }>({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params.page) sp.set("page", String(params.page));
        if (params.type) sp.set("type", params.type);
        if (params.startDate) sp.set("startDate", params.startDate);
        if (params.endDate) sp.set("endDate", params.endDate);
        return `admin/financial/transactions?${sp.toString()}`;
      },
      providesTags: ["Payments", "Payouts", "Escrow"],
    }),

    // ── Account Deletion ──────────────────────────────────────

    requestAccountDeletion: build.mutation<any, { reason?: string }>({
      query: (body) => ({
        url: "account/delete",
        method: "POST",
        body,
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Account deletion scheduled.",
          error: "Failed to schedule deletion.",
        });
      },
    }),

    cancelAccountDeletion: build.mutation<any, void>({
      query: () => ({
        url: "account/delete/cancel",
        method: "POST",
      }),
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Account deletion cancelled.",
          error: "Failed to cancel deletion.",
        });
      },
    }),

    getDeletionStatus: build.query<any, void>({
      query: () => "account/deletion-status",
    }),

    getAdminDeletions: build.query<any, { status?: string; page?: number }>({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params.page) sp.set("page", String(params.page));
        if (params.status) sp.set("status", params.status);
        return `admin/deletions?${sp.toString()}`;
      },
    }),

    adminDeleteUser: build.mutation<any, { cognitoId: string; userType: string; reason?: string; skipGracePeriod?: boolean }>({
      query: ({ cognitoId, ...body }) => ({
        url: `admin/users/${cognitoId}/delete`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["AdminUsers"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "User deletion processed.",
          error: "Failed to process deletion.",
        });
      },
    }),

    // ── Support Tickets ──────────────────────────────────────

    getMyTickets: build.query<any, { page?: number; status?: string }>({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params.page) searchParams.set("page", String(params.page));
        if (params.status) searchParams.set("status", params.status);
        return `support/tickets/my?${searchParams.toString()}`;
      },
      providesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { error: "Failed to fetch tickets." });
      },
    }),

    getTicketDetail: build.query<any, number>({
      query: (id) => `support/tickets/${id}`,
      providesTags: (result, error, id) => [{ type: "SupportTicketDetail", id }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { error: "Failed to fetch ticket." });
      },
    }),

    createTicket: build.mutation<any, { subject: string; description: string; category: string; priority?: string; propertyId?: number; leaseId?: number; paymentReference?: string; attachmentUrls?: string[] }>({
      query: (body) => ({
        url: "support/tickets",
        method: "POST",
        body,
      }),
      invalidatesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Ticket submitted!",
          error: "Failed to submit ticket.",
        });
      },
    }),

    addTicketReply: build.mutation<any, { id: number; content: string; attachmentUrls?: string[] }>({
      query: ({ id, ...body }) => ({
        url: `support/tickets/${id}/replies`,
        method: "POST",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "SupportTickets",
        { type: "SupportTicketDetail", id },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Reply sent!",
          error: "Failed to send reply.",
        });
      },
    }),

    rateTicket: build.mutation<any, { id: number; rating: number; comment?: string }>({
      query: ({ id, ...body }) => ({
        url: `support/tickets/${id}/rate`,
        method: "POST",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "SupportTickets",
        { type: "SupportTicketDetail", id },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Thank you for your feedback!",
          error: "Failed to submit rating.",
        });
      },
    }),

    closeTicket: build.mutation<any, number>({
      query: (id) => ({
        url: `support/tickets/${id}/close`,
        method: "POST",
      }),
      invalidatesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Ticket closed.",
          error: "Failed to close ticket.",
        });
      },
    }),

    reopenTicket: build.mutation<any, number>({
      query: (id) => ({
        url: `support/tickets/${id}/reopen`,
        method: "POST",
      }),
      invalidatesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Ticket reopened.",
          error: "Failed to reopen ticket.",
        });
      },
    }),

    getFaqArticles: build.query<any[], { category?: string } | void>({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.category) searchParams.set("category", params.category);
        return `support/faq?${searchParams.toString()}`;
      },
      providesTags: ["FaqArticles"],
    }),

    getFaqArticle: build.query<any, number>({
      query: (id) => `support/faq/${id}`,
    }),

    // ── Admin Support ────────────────────────────────────────

    getAllTickets: build.query<any, { page?: number; status?: string; category?: string; priority?: string; assignedAdminId?: number; search?: string }>({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params.page) searchParams.set("page", String(params.page));
        if (params.status) searchParams.set("status", params.status);
        if (params.category) searchParams.set("category", params.category);
        if (params.priority) searchParams.set("priority", params.priority);
        if (params.assignedAdminId) searchParams.set("assignedAdminId", String(params.assignedAdminId));
        if (params.search) searchParams.set("search", params.search);
        return `admin/support/tickets?${searchParams.toString()}`;
      },
      providesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, { error: "Failed to fetch tickets." });
      },
    }),

    assignTicket: build.mutation<any, { id: number; adminId: number }>({
      query: ({ id, adminId }) => ({
        url: `admin/support/tickets/${id}/assign`,
        method: "PUT",
        body: { adminId },
      }),
      invalidatesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Ticket assigned!",
          error: "Failed to assign ticket.",
        });
      },
    }),

    updateTicketStatus: build.mutation<any, { id: number; status: string }>({
      query: ({ id, status }) => ({
        url: `admin/support/tickets/${id}/status`,
        method: "PUT",
        body: { status },
      }),
      invalidatesTags: (result, error, { id }) => [
        "SupportTickets",
        { type: "SupportTicketDetail", id },
      ],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Status updated!",
          error: "Failed to update status.",
        });
      },
    }),

    updateTicketPriority: build.mutation<any, { id: number; priority: string }>({
      query: ({ id, priority }) => ({
        url: `admin/support/tickets/${id}/priority`,
        method: "PUT",
        body: { priority },
      }),
      invalidatesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Priority updated!",
          error: "Failed to update priority.",
        });
      },
    }),

    escalateTicket: build.mutation<any, number>({
      query: (id) => ({
        url: `admin/support/tickets/${id}/escalate`,
        method: "PUT",
      }),
      invalidatesTags: ["SupportTickets"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Ticket escalated!",
          error: "Failed to escalate ticket.",
        });
      },
    }),

    addInternalNote: build.mutation<any, { id: number; content: string }>({
      query: ({ id, content }) => ({
        url: `admin/support/tickets/${id}/internal-note`,
        method: "POST",
        body: { content },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: "SupportTicketDetail", id }],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Note added!",
          error: "Failed to add note.",
        });
      },
    }),

    getSupportAnalytics: build.query<any, void>({
      query: () => "admin/support/analytics",
      providesTags: ["SupportTickets"],
    }),

    getSlABreaches: build.query<any[], void>({
      query: () => "admin/support/sla-breaches",
      providesTags: ["SupportTickets"],
    }),

    getCannedResponses: build.query<any[], { category?: string } | void>({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.category) searchParams.set("category", params.category);
        return `admin/support/canned-responses?${searchParams.toString()}`;
      },
      providesTags: ["CannedResponses"],
    }),

    createCannedResponse: build.mutation<any, { title: string; content: string; category?: string }>({
      query: (body) => ({
        url: "admin/support/canned-responses",
        method: "POST",
        body,
      }),
      invalidatesTags: ["CannedResponses"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Canned response created!",
          error: "Failed to create response.",
        });
      },
    }),

    updateCannedResponse: build.mutation<any, { id: number; title?: string; content?: string; category?: string; isActive?: boolean }>({
      query: ({ id, ...body }) => ({
        url: `admin/support/canned-responses/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["CannedResponses"],
    }),

    deleteCannedResponse: build.mutation<any, number>({
      query: (id) => ({
        url: `admin/support/canned-responses/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["CannedResponses"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Response deleted.",
          error: "Failed to delete response.",
        });
      },
    }),

    createFaqArticle: build.mutation<any, { title: string; content: string; category: string; sortOrder?: number }>({
      query: (body) => ({
        url: "admin/support/faq",
        method: "POST",
        body,
      }),
      invalidatesTags: ["FaqArticles"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Article created!",
          error: "Failed to create article.",
        });
      },
    }),

    updateFaqArticle: build.mutation<any, { id: number; title?: string; content?: string; category?: string; sortOrder?: number; isPublished?: boolean }>({
      query: ({ id, ...body }) => ({
        url: `admin/support/faq/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["FaqArticles"],
    }),

    deleteFaqArticle: build.mutation<any, number>({
      query: (id) => ({
        url: `admin/support/faq/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["FaqArticles"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Article deleted.",
          error: "Failed to delete article.",
        });
      },
    }),

    // ─── ADMIN GOVERNANCE ───

    getAdmins: build.query<any[], void>({
      query: () => "admin/admins",
      providesTags: ["Admins"],
    }),

    deactivateAdmin: build.mutation<any, string>({
      query: (cognitoId) => ({
        url: `admin/admins/${cognitoId}/deactivate`,
        method: "PUT",
      }),
      invalidatesTags: ["Admins"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Admin deactivated.",
          error: "Failed to deactivate admin.",
        });
      },
    }),

    reactivateAdmin: build.mutation<any, string>({
      query: (cognitoId) => ({
        url: `admin/admins/${cognitoId}/reactivate`,
        method: "PUT",
      }),
      invalidatesTags: ["Admins"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Admin reactivated.",
          error: "Failed to reactivate admin.",
        });
      },
    }),

    changeAdminRole: build.mutation<any, { cognitoId: string; role: string }>({
      query: ({ cognitoId, role }) => ({
        url: `admin/admins/${cognitoId}/role`,
        method: "PUT",
        body: { role },
      }),
      invalidatesTags: ["Admins"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Admin role updated.",
          error: "Failed to update admin role.",
        });
      },
    }),

    getAdminInvitations: build.query<any[], { status?: string } | void>({
      query: (params) => ({
        url: "admin/invitations",
        params: params && (params as any).status ? { status: (params as any).status } : undefined,
      }),
      providesTags: ["AdminInvitations"],
    }),

    createAdminInvitation: build.mutation<any, { email: string; role: string; ipAllowlist?: string[] }>({
      query: (body) => ({
        url: "admin/invitations",
        method: "POST",
        body,
      }),
      invalidatesTags: ["AdminInvitations"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Invitation sent.",
          error: "Failed to send invitation.",
        });
      },
    }),

    revokeAdminInvitation: build.mutation<any, { id: number; reason?: string }>({
      query: ({ id, reason }) => ({
        url: `admin/invitations/${id}`,
        method: "DELETE",
        body: { reason },
      }),
      invalidatesTags: ["AdminInvitations"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Invitation revoked.",
          error: "Failed to revoke invitation.",
        });
      },
    }),

    activateAdminInvitation: build.mutation<any, number>({
      query: (id) => ({
        url: `admin/invitations/${id}/activate`,
        method: "POST",
      }),
      invalidatesTags: ["AdminInvitations", "Admins"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Admin activated.",
          error: "Failed to activate admin.",
        });
      },
    }),

    // ─── AUDIT LOG ───

    getAuditLog: build.query<any, { entityType?: string; action?: string; actorId?: string; from?: string; to?: string; limit?: number; cursor?: string }>({
      query: (filters) => ({
        url: "admin/audit-log",
        params: filters,
      }),
      providesTags: ["AuditLog"],
    }),

    // ─── FOUR-EYES ───

    getFourEyesQueue: build.query<any[], { status?: string } | void>({
      query: (params) => ({
        url: "admin/four-eyes",
        params: params && (params as any).status ? { status: (params as any).status } : undefined,
      }),
      transformResponse: (response: any) =>
        Array.isArray(response) ? response : response?.rows ?? [],
      providesTags: ["FourEyes"],
    }),

    approveFourEyes: build.mutation<any, number>({
      query: (id) => ({
        url: `admin/four-eyes/${id}/approve`,
        method: "POST",
      }),
      invalidatesTags: ["FourEyes"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Approved.",
          error: "Failed to approve.",
        });
      },
    }),

    rejectFourEyes: build.mutation<any, { id: number; reason?: string }>({
      query: ({ id, reason }) => ({
        url: `admin/four-eyes/${id}/reject`,
        method: "POST",
        body: { reason },
      }),
      invalidatesTags: ["FourEyes"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Rejected.",
          error: "Failed to reject.",
        });
      },
    }),

    // ─── PLATFORM SETTINGS ───

    getPlatformSettings: build.query<Record<string, string>, void>({
      query: () => "admin/settings",
      providesTags: ["PlatformSettings"],
    }),

    updatePlatformSetting: build.mutation<any, { key: string; value: string }>({
      query: (body) => ({
        url: "admin/settings",
        method: "PUT",
        body,
      }),
      invalidatesTags: ["PlatformSettings"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Setting updated.",
          error: "Failed to update setting.",
        });
      },
    }),

    // Lawyer stamp upload — multipart (field name "stamp"). Server requires
    // SuperAdmin + fresh MFA and only accepts PNG/JPEG/WebP.
    uploadLawyerStamp: build.mutation<{ lawyerStampUrl: string }, FormData>({
      query: (file) => ({
        url: "admin/settings/lawyer-stamp",
        method: "POST",
        body: file,
      }),
      invalidatesTags: ["PlatformSettings"],
      async onQueryStarted(_, { queryFulfilled }) {
        await withToast(queryFulfilled, {
          success: "Lawyer stamp updated. New leases will use it.",
          error: "Failed to upload stamp.",
        });
      },
    }),
  }),
});

export const {
  useGetAuthUserQuery,
  useGetPropertiesQuery,
  useGetTenantQuery,
  useGetPropertyQuery,
  useGetCurrentResidencesQuery,
  useGetManagerPropertiesQuery,
  useGetLeasesQuery,
  useGetPaymentsQuery,
  useGetPropertyPaymentsQuery,
  useGetPropertyLeasesQuery,
  useCreatePropertyMutation,
  useUpdatePropertyMutation,
  useGetLeaseClausesQuery,
  useUpdateLeaseClausesMutation,
  useDeletePropertyMutation,
  useUpdateTenantSettingsMutation,
  useUpdateManagerSettingsMutation,
  useUploadAgencyLogoMutation,
  useAddFavoritePropertyMutation,
  useRemoveFavoritePropertyMutation,
  useGetApplicationsQuery,
  useUpdateApplicationStatusMutation,
  useCreateApplicationMutation,
  useUpdateApplicationMutation,
  useResubmitApplicationMutation,
  useWithdrawApplicationMutation,
  useUploadProfileImageMutation,
  // Admin
  useGetAdminAnalyticsQuery,
  useGetOpsSummaryQuery,
  useGetOpsLandlordsQuery,
  useGetOpsLandlordQuery,
  useGetOpsAgentsQuery,
  useAssignOpsLandlordMutation,
  useGetOpsPropertiesQuery,
  useGetOpsPropertyQuery,
  useGetOpsApplicationsQuery,
  useGetOpsLeasesQuery,
  useOpsCountersignLeaseMutation,
  useOpsReviewLeaseTerminationMutation,
  useOpsReleaseLeaseUnitMutation,
  useGetOpsMaintenanceQuery,
  useOpsUpdateMaintenanceMutation,
  useGetOpsRenewalsQuery,
  useOpsProcessRenewalMutation,
  useGetOpsBookingsQuery,
  useOpsConfirmBookingMutation,
  useLazyGetOpsSearchQuery,
  useOpsBulkCountersignMutation,
  useOpsBulkProcessRenewalsMutation,
  useGetOpsAgentsOverviewQuery,
  useGetOpsAgentDetailQuery,
  useGetAdminListingsQuery,
  useGetAdminPendingListingsQuery,
  useGetFlaggedListingsQuery,
  useApproveListingMutationMutation,
  useRejectListingMutationMutation,
  useSuspendListingMutationMutation,
  useSetListingVerifiedMutation,
  useGetAdminUsersQuery,
  useGetAdminReportsQuery,
  useResolveReportMutationMutation,
  useCreateReportMutation,
  useGetPendingVerificationsQuery,
  useVerifyUserMutationMutation,
  useSubmitVerificationDocMutation,
  useGetSmileVerificationTokenMutation,
  useUploadSignatureMutation,
  useGetSignatureQuery,
  // Reviews
  useGetPropertyReviewsQuery,
  useCreateReviewMutation,
  useDeleteReviewMutation,
  // Paystack
  useInitiatePaymentMutation,
  useVerifyPaymentQuery,
  // Property Verification
  useSubmitForReviewMutation,
  useUploadDocumentsMutation,
  // Messaging
  useGetConversationsQuery,
  useGetConversationMessagesQuery,
  useSendMessageMutation,
  useStartPropertyConversationMutation,
  useGetUnreadCountQuery,
  // Notifications
  useGetNotificationsQuery,
  useGetUnreadNotificationCountQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  // AI
  useGenerateDescriptionMutation,
  useSuggestPriceMutation,
  useParseSearchQueryMutation,
  // Maintenance
  useGetMyMaintenanceRequestsQuery,
  useGetManagerMaintenanceRequestsQuery,
  useCreateMaintenanceRequestMutation,
  useUpdateMaintenanceStatusMutation,
  // Tenant Leases
  useGetTenantLeasesQuery,
  useAcceptLeaseMutation,
  useRequestLeaseTerminationMutation,
  useReviewLeaseTerminationMutation,
  useReleaseLeaseUnitMutation,
  useCounterSignLeaseMutation,
  // Lease Renewal
  useRequestLeaseRenewalMutation,
  useProcessLeaseRenewalMutation,
  useGetRenewalRequestsQuery,
  // Saved Searches
  useGetSavedSearchesQuery,
  useCreateSavedSearchMutation,
  useDeleteSavedSearchMutation,
  // Market Data
  useGetMarketDataQuery,
  useGetNeighborhoodGuideQuery,
  useGetAgentDirectoryQuery,
  useGetAgentProfileQuery,
  // Landing Page
  useGetFeaturedPropertiesQuery,
  useGetCityStatsQuery,
  // Featured Listings
  usePromotePropertyMutation,
  // Subscriptions
  useGetSubscriptionPlansQuery,
  useGetMySubscriptionQuery,
  useVerifySubscriptionMutation,
  useSubscribeMutation,
  useCancelSubscriptionMutation,
  useGetSubscriptionAnalyticsQuery,
  useAdminUpdateSubscriptionMutation,
  // Landlord Subscriptions
  useGetLandlordSubscriptionPlansQuery,
  useGetMyLandlordSubscriptionQuery,
  useLandlordSubscribeMutation,
  useVerifyLandlordSubscriptionMutation,
  useCancelLandlordSubscriptionMutation,
  useAdminUpdateLandlordSubscriptionMutation,
  useGetLandlordSubscriptionAnalyticsQuery,
  // Application Fee
  usePayApplicationFeeMutation,
  useVerifyApplicationFeeQuery,
  // Batch Verify + Appeals
  useBatchVerifyUsersMutation,
  useSubmitAppealMutation,
  useGetMyAppealQuery,
  useGetPendingAppealsQuery,
  useReviewAppealMutation,
  // Refunds
  useRequestRefundMutation,
  useGetMyRefundsQuery,
  useGetAdminRefundsQuery,
  useReviewRefundMutation,
  useProcessRefundMutation,
  // Bookings
  useGetMyBookingsQuery,
  useGetManagerBookingsQuery,
  useGetPropertyBookingsQuery,
  useCheckAvailabilityQuery,
  useCreateBookingMutation,
  useInitiateBookingPaymentMutation,
  useVerifyBookingPaymentQuery,
  useConfirmBookingMutation,
  useCancelBookingMutation,
  // Agent Search
  useSearchManagersQuery,
  // Landlords
  useGetLandlordQuery,
  useCreateLandlordMutation,
  useUpdateLandlordMutation,
  useGetLandlordPropertiesQuery,
  useGetLandlordPropertyOverviewQuery,
  useAssignAgentMutation,
  useRemoveAgentMutation,
  useGetLandlordAnalyticsQuery,
  useGetManagerAnalyticsQuery,
  useSubmitOwnershipVerificationMutation,
  useGetMyOwnershipVerificationsQuery,
  useGetAllOwnershipVerificationsQuery,
  useReviewOwnershipVerificationMutation,
  useUploadManagementAgreementMutation,
  useSubmitManagerOwnershipDocumentMutation,
  useGetMyManagerOwnershipDocumentsQuery,
  // Payment Infrastructure
  useGetBanksQuery,
  useResolveAccountQuery,
  useSavePayoutAccountMutation,
  useGetMyPayoutAccountQuery,
  useGetEarningsSummaryQuery,
  useGetMyPayoutsQuery,
  useGetManagedPropertyPaymentsQuery,
  useGetFinancialActivityQuery,
  useConfigurePropertySplitMutation,
  useGetPropertySplitQuery,
  useGenerateMoveInInvoiceMutation,
  useGetMyInvoicesQuery,
  useGetMoveInInvoiceQuery,
  usePayMoveInInvoiceMutation,
  useVerifyMoveInPaymentQuery,
  useGetEscrowHoldsQuery,
  useReleaseDepositMutation,
  useTriggerPayoutMutation,
  useGetAllPayoutsQuery,
  useRetryPayoutMutation,
  useBulkTriggerPayoutsMutation,
  useGetPayoutBreakdownQuery,
  // Admin Financial
  useGetFinancialOverviewQuery,
  useGetAdminEscrowHoldsQuery,
  useGetTransactionLogQuery,
  // Account Deletion
  useRequestAccountDeletionMutation,
  useCancelAccountDeletionMutation,
  useGetDeletionStatusQuery,
  useGetAdminDeletionsQuery,
  useAdminDeleteUserMutation,
  // Support Tickets
  useGetMyTicketsQuery,
  useGetTicketDetailQuery,
  useCreateTicketMutation,
  useAddTicketReplyMutation,
  useRateTicketMutation,
  useCloseTicketMutation,
  useReopenTicketMutation,
  useGetFaqArticlesQuery,
  useGetFaqArticleQuery,
  // Admin Support
  useGetAllTicketsQuery,
  useAssignTicketMutation,
  useUpdateTicketStatusMutation,
  useUpdateTicketPriorityMutation,
  useEscalateTicketMutation,
  useAddInternalNoteMutation,
  useGetSupportAnalyticsQuery,
  useGetSlABreachesQuery,
  useGetCannedResponsesQuery,
  useCreateCannedResponseMutation,
  useUpdateCannedResponseMutation,
  useDeleteCannedResponseMutation,
  useCreateFaqArticleMutation,
  useUpdateFaqArticleMutation,
  useDeleteFaqArticleMutation,
  useGetAdminsQuery,
  useDeactivateAdminMutation,
  useReactivateAdminMutation,
  useChangeAdminRoleMutation,
  useGetAdminInvitationsQuery,
  useCreateAdminInvitationMutation,
  useRevokeAdminInvitationMutation,
  useActivateAdminInvitationMutation,
  useGetAuditLogQuery,
  useGetFourEyesQueueQuery,
  useApproveFourEyesMutation,
  useRejectFourEyesMutation,
  useGetPlatformSettingsQuery,
  useUpdatePlatformSettingMutation,
  useUploadLawyerStampMutation,
} = api;