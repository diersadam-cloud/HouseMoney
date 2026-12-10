/** Weather conditions as reported by Home Assistant weather entities (https://www.home-assistant.io/integrations/weather/). */
export type WeatherIcon = "sun" | "moon" | "partly" | "cloud" | "fog" | "drizzle" | "rain" | "snow" | "storm";

const CONDITIONS: Record<string, { label: string; icon: WeatherIcon }> = {
  "sunny": { label: "Sunny", icon: "sun" },
  "clear-night": { label: "Clear", icon: "moon" },
  "partlycloudy": { label: "Partly cloudy", icon: "partly" },
  "cloudy": { label: "Cloudy", icon: "cloud" },
  "fog": { label: "Fog", icon: "fog" },
  "rainy": { label: "Rain", icon: "rain" },
  "pouring": { label: "Heavy rain", icon: "rain" },
  "lightning": { label: "Thunderstorms", icon: "storm" },
  "lightning-rainy": { label: "Thunderstorms", icon: "storm" },
  "snowy": { label: "Snow", icon: "snow" },
  "snowy-rainy": { label: "Sleet", icon: "snow" },
  "hail": { label: "Hail", icon: "snow" },
  "windy": { label: "Windy", icon: "cloud" },
  "windy-variant": { label: "Windy and cloudy", icon: "cloud" },
  "exceptional": { label: "Severe weather", icon: "storm" },
};

export function describeCondition(condition: string | null | undefined): { label: string; icon: WeatherIcon } {
  return (condition && CONDITIONS[condition]) || { label: condition ? condition.replace(/-/g, " ") : "Unknown", icon: "cloud" };
}
