"use client";

import { useCreatePropertyMutation, useGetAuthUserQuery } from "@/state/api";
import { useForm } from "react-hook-form";
import { PropertyFormData, propertySchema } from "@/lib/schemas";
import { zodResolver } from "@hookform/resolvers/zod";
import Header from "@/components/Header";
import { Form } from "@/components/ui/form";
import { CustomFormField } from "@/components/FormField";
import { PropertyTypeEnum, AmenityEnum, HighlightEnum } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";


const NewProperty = () => {

    const router = useRouter();

    const [createProperty] = useCreatePropertyMutation();
    const { data: authUser } = useGetAuthUserQuery();

    const form = useForm<PropertyFormData>({
        resolver: zodResolver(propertySchema),
        defaultValues: {
            name: "",
            description: "",
            pricePerMonth: 1000,
            securityDeposit: 500,
            applicationFee: 100,
            isPetsAllowed: true,
            isParkingIncluded: true,
            photoUrls: [],
            amenities: "",
            highlights: "",
            beds: 1,
            baths: 1,
            squareFeet: 1000,
            // propertyType: "",
            address: "",
            city: "",
            state: "",
            country: "",
            postalCode: "",
        }
    });

    const onSubmit = async (data: PropertyFormData) => {
        if (!authUser?.cognitoInfo?.userId) {
            throw new Error("No manager ID found");
        }

        const formData = new FormData(); // Create a FormData object for file uploads

        Object.entries(data).forEach(([key, value]) => {
            if (key === "photoUrls") {
                const files = value as File[];

                files.forEach((file: File) => {
                    formData.append("photos", file); // Append each file
                });
            } else if (Array.isArray(value)) {
                formData.append(key, JSON.stringify(value)); // Convert arrays to JSON strings
            } else {
                formData.append(key, value.toString()); // Append other fields as strings
            }
        });

        formData.append("managerCognitoId", authUser.cognitoInfo.userId); // Append managerId

        await createProperty(formData);

        router.push("/managers/properties");
    };

    return (
        <div className="dashboard-container">
            <Header
                title="Add New Property"
                subTitle="Create a new property listing with detailed information"
            />

            <div className="bg-white rounded-xl p-6">
                <Form {...form}>
                    <form 
                        onSubmit={form.handleSubmit(onSubmit)} 
                        className="space-y-10 p-4"
                    >
                        {/* Basic Information */}
                        <div>
                            <h2 className="text-lg font-semibold mb-4">Basic Information</h2>

                            <div className="space-y-4">
                                <CustomFormField name="name" label="Property Name" />

                                <CustomFormField
                                    name="description"
                                    label="Description"
                                    type="textarea"
                                />
                            </div>
                        </div>

                        <hr className="py-6 border-gray-200" />

                        {/* Fees */}
                        <div className="space-y-4">
                            <h2 className="text-lg font-semibold mb-4">Fees</h2>

                            <CustomFormField
                                name="pricePerMonth"
                                label="Price per Month ($)"
                                type="number"
                            />

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <CustomFormField
                                    name="securityDeposit"
                                    label="Security Deposit ($)"
                                    type="number"
                                />

                                <CustomFormField
                                    name="applicationFee"
                                    label="Application Fee ($)"
                                    type="number"
                                />
                            </div>
                        </div>

                        <hr className="py-6 border-gray-200" />

                        {/* Property Details */}
                        <div className="space-y-4">
                            <h2 className="text-lg font-semibold mb-4">Property Details</h2>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <CustomFormField
                                    name="beds"
                                    label="Number of Beds"
                                    type="number"
                                />

                                <CustomFormField
                                    name="baths"
                                    label="Number of Baths"
                                    type="number"
                                />

                                <CustomFormField
                                    name="squareFeet"
                                    label="Square Feet"
                                    type="number"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                                <CustomFormField 
                                    name="isPetsAllowed"
                                    label="Pets Allowed"
                                    type="switch"
                                />

                                <CustomFormField 
                                    name="isParkingIncluded"
                                    label="Parking Included"
                                    type="switch"
                                />
                            </div>

                            <div className="mt-4">
                                <CustomFormField
                                    name="propertyType"
                                    label="Property Type"
                                    type="select"
                                    options={Object.keys(PropertyTypeEnum).map((type) => ({
                                        value: type,
                                        label: type
                                    }))}
                                />
                            </div>
                        </div>

                        <hr className="py-6 border-gray-200" />

                        {/* Amenities and Highlights */}
                        <div>
                            <h2 className="text-lg font-semibold mb-4">Amenities & Highlights</h2>

                            <div className="space-y-4">
                                <CustomFormField
                                    name="amenities"
                                    label="Amenities"
                                    type="select"
                                    options={Object.keys(AmenityEnum).map((amenity) => ({
                                        value: amenity,
                                        label: amenity
                                    }))}
                                />

                                <CustomFormField
                                    name="highlights"
                                    label="Highlights"
                                    type="select"
                                    options={Object.keys(HighlightEnum).map((highlight) => ({
                                        value: highlight,
                                        label: highlight
                                    }))}
                                />
                            </div>
                        </div>

                        <hr className="py-6 border-gray-200" />

                        {/* Photos */}
                        <div>
                            <h2 className="text-lg font-semibold mb-4">Photos</h2>

                            <CustomFormField
                                name="photoUrls"
                                label="Upload Photos"
                                type="file"
                                accept="image/*"
                            />
                        </div>

                        <hr className="py-6 border-gray-200" />

                        {/* Additional Information */}
                        <div className="space-y-4">
                            <h2 className="text-lg font-semibold mb-4">Additional Information</h2>

                            <CustomFormField name="address" label="Address" />

                            <div className="flex justify-between gap-4">
                                <CustomFormField name="city" label="City" className="w-full" />

                                <CustomFormField name="state" label="State" className="w-full" />

                                <CustomFormField name="postalCode" label="Postal Code" className="w-full" />
                            </div>

                            <CustomFormField name="country" label="Country" />
                        </div>

                        <Button
                            type="submit"
                            className="bg-primary-700 text-white w-full mt-6"
                        >
                            Create Property
                        </Button>
                    </form>
                </Form>
            </div>
        </div>
    );
}

export default NewProperty;