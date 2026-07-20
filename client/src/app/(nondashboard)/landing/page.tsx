"use client";

import React from 'react'
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useGetAuthUserQuery } from '@/state/api';
import HeroSection from './HeroSection';
import FeaturedListingsSection from './FeaturedListingsSection';
import JustListedSection from './JustListedSection';
import TrendingCitiesSection from './TrendingCitiesSection';
import FeaturesSection from './FeaturesSection';
import DiscoverSection from './DiscoverSection';
import CallToActionSection from './CallToActionSection';
import FooterSection from './FooterSection';

const Landing = () => {
  const router = useRouter();
  const { data: authUser } = useGetAuthUserQuery();

  useEffect(() => {
    if (authUser?.userRole?.toLowerCase() === 'manager') {
      router.replace('/managers/properties');
    }
  }, [authUser, router]);

  if (authUser?.userRole?.toLowerCase() === 'manager') return null;

  return (
    <div>
      <HeroSection />

      <FeaturedListingsSection />

      <TrendingCitiesSection />

      <JustListedSection />

      <FeaturesSection />

      <DiscoverSection />

      <CallToActionSection />

      <FooterSection />
    </div>
  );
}

export default Landing;