import { createNewUserInDatabase } from "@/lib/utils";
import { Manager, Tenant } from "@/types/prismaTypes";
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { fetchAuthSession, getCurrentUser } from "aws-amplify/auth";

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
  tagTypes: ["Tenants", "Managers"],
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
      invalidatesTags: (result) => [{ type: 'Tenants', id: result?.id }],

    }),

    updateManagerSettings: build.mutation<Manager, {cognitoId: string} & Partial<Manager>>({
      query: ({ cognitoId, ...updatedManager }) => ({
        url: `/managers/${cognitoId}`,
        method: "PUT",
        body: updatedManager,
      }),
      invalidatesTags: (result) => [{ type: 'Managers', id: result?.id }],
    })
  }),
});

export const { 
  useGetAuthUserQuery, 
  useUpdateTenantSettingsMutation, 
  useUpdateManagerSettingsMutation 
} = api;