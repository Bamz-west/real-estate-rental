import { cleanParams, createNewUserInDatabase } from "@/lib/utils";
import { Lease, Manager, Payment, Property, Tenant } from "@/types/prismaTypes";
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { fetchAuthSession, getCurrentUser } from "aws-amplify/auth";
import { FiltersState } from ".";

export const api = createApi({
  baseQuery: fetchBaseQuery({
    baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
    prepareHeaders: async (headers) => {
      const session = await fetchAuthSession();
      const { idToken } = session.tokens ?? {};

      if (idToken) {
        headers.set("Authorization", `Bearer ${idToken}`);
      }

      return headers;
    }
  }),
  reducerPath: "api",
  // State that this API will manage and save in the Redux store
  tagTypes: ["Tenants", "Managers", "Properties", "PropertyDetails", "Leases", "Payments"],
  // This is where we define our endpoints
  // Queries are used for fetching data (e.g., GET requests)
  endpoints: (build) => ({
    getAuthUser: build.query<User, void>({
      queryFn: async (_, _queryApi, _extraOptions, fetchWithBQ) => {
        try {
          const session = await fetchAuthSession();
          // console.log("session:", session);
          const { idToken } = session.tokens ?? {};
          const user = await getCurrentUser();
          const userRole = idToken?.payload["custom:role"] as string;

          const endpoint = userRole === "manager" ? `/managers/${user.userId}` : `/tenants/${user.userId}`;

          let userDetailsResponse = await fetchWithBQ(endpoint); // Info from our own database

          // If the user details response is not successful, create new user
          if (userDetailsResponse.error && userDetailsResponse.error.status === 404) {
            userDetailsResponse = await createNewUserInDatabase(
              user,
              idToken,
              userRole,
              fetchWithBQ
            )
          }

          return {
            data: {
              cognitoInfo: {...user}, // Info from cognito
              userInfo: userDetailsResponse.data as Tenant | Manager, // Info from db
              userRole
            }
          }
        } catch (error: any) {
          return { error: error.message || "Failed to fetch user details" };
        }
      }
    }),

    updateManagerSettings: build.mutation<Manager, {cognitoId: string} & Partial<Manager>>({
      query: ({ cognitoId, ...updatedManager }) => ({
        url: `/managers/${cognitoId}`,
        method: "PUT",
        body: updatedManager,
      }),
      invalidatesTags: (result) => [{ type: 'Managers', id: result?.id }],
    }),

    // PROPERTY RELATED ENDPOINTS
    getProperties: build.query<Property[], Partial<FiltersState> & { favoriteIds?: number[]}>({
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
          longitude: filters.coordinates?.[0]
        });

        return { url: "properties", params };
      },
      // ProvidesTags for Query AND InvalidatesTags for Mutation
      // When Mutation updates data, the cooresponding data in invalidatesTags is reFetched
      providesTags: (result) => 
        result
          ? [
            ...result.map(({ id }) => ({ type: "Properties" as const, id })),
            { type: "Properties", id: "LIST" } // Use "LIST" when a mutation impacts the entire collection
          ]
          : [
            { type: "Properties", id: "LIST" }
          ],
    }),

    getProperty: build.query<Property, number>({
      query: (id) => `properties/${id}`,
      providesTags: (result, error, id) => [{ type: "PropertyDetails", id }]
    }),

    // TENANT RELATED ENPOINTS
    getTenant: build.query<Tenant, string>({
      query: (cognitoId) => `tenants/${cognitoId}`,
      providesTags: (result) => [{ type: "Tenants", id: result?.id }]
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
      invalidatesTags: (result) => 
        result ? [{ type: "Tenants", id: result.id }] : []
    }),

    addFavoriteProperty: build.mutation<Tenant, { cognitoId: string; propertyId: number}>({
      query: ({ cognitoId, propertyId }) => ({
        url: `tenants/${cognitoId}/favorites/${propertyId}`,
        method: "POST"
      }),
      invalidatesTags: (result) => [
        { type: 'Tenants', id: result?.id },
        { type: 'Properties', id: "LIST" },
      ]
    }),
    
    removeFavoriteProperty: build.mutation<Tenant, { cognitoId: string; propertyId: number}>({
      query: ({ cognitoId, propertyId }) => ({
        url: `tenants/${cognitoId}/favorites/${propertyId}`,
        method: "DELETE"
      }),
      invalidatesTags: (result) => [
        { type: 'Tenants', id: result?.id },
        { type: 'Properties', id: "LIST" },
      ]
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
      ]
    }),

    // LEASE RELATED ENDPOINTS
    getLeases: build.query<Lease[], number>({
      query: () => "leases",
      providesTags: ["Leases"]
    }),
    
    getPropertyLeases: build.query<Lease[], number>({
      query: (propertyId) => `properties/${propertyId}/leases`,
      providesTags: ["Leases"]
    }),
    
    getPayments: build.query<Payment[], number>({
      query: (leaseId) => `leases/${leaseId}/payments`,
      providesTags: ["Payments"]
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
  useGetPropertyLeasesQuery,
  useCreatePropertyMutation,
  useUpdateTenantSettingsMutation, 
  useUpdateManagerSettingsMutation,
  useAddFavoritePropertyMutation,
  useRemoveFavoritePropertyMutation,
} = api;