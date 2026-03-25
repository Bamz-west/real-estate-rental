import { useGetPropertyQuery } from '@/state/api';
import { Bath, Bed, House, MapPin, Star, ShieldCheck, Sofa, Zap, Video, Building2 } from 'lucide-react';
import { getEmbedUrl } from '@/lib/videoUtils';
import { formatNaira } from '@/lib/utils';

const PropertyOverview = ({ propertyId }: PropertyOverviewProps) => {
    const { data: property, isError, isLoading } = useGetPropertyQuery(propertyId);

    if (isLoading) return (
        <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
    );

    if(isError || !property) {
        return <div className="text-center py-20 text-muted-foreground">Property not found</div>
    };

    return (
        <div>
            {/* Breadcrumb */}
            <div className="text-sm text-muted-foreground mb-4">
                {property.location?.country}
                <span className="mx-1.5">/</span>
                {property.location?.state}
                <span className="mx-1.5">/</span>
                <span className="text-foreground font-medium">{property.location?.city}</span>
            </div>

            {/* Header */}
            <div className="mb-6">
                <h1 className="text-2xl md:text-3xl font-bold text-foreground mb-3">{property.name}</h1>

                <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
                    <div className="flex items-center text-muted-foreground text-sm">
                        <MapPin className="w-4 h-4 mr-1.5 text-muted-foreground" />
                        {property.location?.city}, {property.location?.state}, {property.location?.country}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex items-center gap-1">
                            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                            <span className="text-sm font-semibold text-foreground">
                                {property.averageRating?.toFixed(1) || "0.0"}
                            </span>
                            <span className="text-sm text-muted-foreground">
                                ({property.numberOfReviews || 0} reviews)
                            </span>
                        </div>
                        {property.isFurnished && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-primary-50 text-primary-700">
                                <Sofa className="w-3.5 h-3.5" /> Furnished
                            </span>
                        )}
                        {property.isServiced && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700">
                                <Zap className="w-3.5 h-3.5" /> Serviced
                            </span>
                        )}
                        {property.status === "Live" && (
                            <div className="flex items-center gap-1 text-emerald-600">
                                <ShieldCheck className="w-4 h-4" />
                                <span className="text-sm font-medium">Verified</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Key Stats */}
            <div className="bg-muted rounded-2xl p-6 mb-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
                    <div>
                        {property.listingMode === "Shortlet" ? (
                            <>
                                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Nightly Rate</p>
                                <p className="text-lg font-bold text-foreground">{formatNaira(property.nightlyPrice || 0)}</p>
                            </>
                        ) : (
                            <>
                                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Monthly Rent</p>
                                <p className="text-lg font-bold text-foreground">{formatNaira(property.pricePerMonth)}</p>
                                {property.nightlyPrice && property.listingMode === "Both" && (
                                    <p className="text-xs text-muted-foreground mt-0.5">{formatNaira(property.nightlyPrice)}/night</p>
                                )}
                                {property.pricePerAnnum && (
                                    <p className="text-xs text-muted-foreground mt-0.5">{formatNaira(property.pricePerAnnum)}/yr</p>
                                )}
                            </>
                        )}
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Bedrooms</p>
                        <div className="flex items-center gap-1.5">
                            <Bed className="w-4 h-4 text-muted-foreground" />
                            <p className="text-lg font-bold text-foreground">{property.beds}</p>
                        </div>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Bathrooms</p>
                        <div className="flex items-center gap-1.5">
                            <Bath className="w-4 h-4 text-muted-foreground" />
                            <p className="text-lg font-bold text-foreground">{property.baths}</p>
                        </div>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Area</p>
                        <div className="flex items-center gap-1.5">
                            <House className="w-4 h-4 text-muted-foreground" />
                            <p className="text-lg font-bold text-foreground">{property.squareFeet.toLocaleString()} sqm</p>
                        </div>
                    </div>
                    {property.totalUnits > 1 && (
                        <div>
                            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Available Units</p>
                            <div className="flex items-center gap-1.5">
                                <Building2 className="w-4 h-4 text-muted-foreground" />
                                <p className="text-lg font-bold text-foreground">
                                    {(property as any).availableUnits ?? property.totalUnits}
                                    <span className="text-sm font-normal text-muted-foreground"> / {property.totalUnits}</span>
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Description */}
            <div className="mb-8">
                <h2 className="text-lg font-semibold text-foreground mb-3">About this property</h2>
                <p className="text-muted-foreground leading-relaxed">{property.description}</p>
            </div>

            {/* Video Tour */}
            {property.videoTourUrl && getEmbedUrl(property.videoTourUrl) && (
                <div className="mb-8">
                    <h2 className="text-lg font-semibold text-foreground mb-3 flex items-center gap-2">
                        <Video className="w-5 h-5" /> Video Tour
                    </h2>
                    <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-border/50">
                        <iframe
                            src={getEmbedUrl(property.videoTourUrl)!}
                            title="Video Tour"
                            className="absolute inset-0 w-full h-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                        />
                    </div>
                </div>
            )}
        </div>
    );
};

export default PropertyOverview;
