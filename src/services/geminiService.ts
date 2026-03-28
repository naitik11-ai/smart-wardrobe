import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

export interface WardrobeItemMetadata {
  category: "top" | "bottom" | "outerwear" | "shoes" | "accessory";
  color: string;
  season: "spring" | "summer" | "fall" | "winter" | "all";
  occasion: "casual" | "formal" | "sport" | "business" | "party";
  tags: string[];
}

export async function analyzeClothingImage(base64Image: string): Promise<WardrobeItemMetadata> {
  const model = "gemini-3-flash-preview";
  
  const mimeTypeMatch = base64Image.match(/^data:(image\/[a-zA-Z+]+);base64,/);
  const mimeType = mimeTypeMatch ? mimeTypeMatch[1] : "image/jpeg";
  const data = base64Image.split(',')[1] || base64Image;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: "Analyze this clothing item and provide metadata in JSON format. Categories: top, bottom, outerwear, shoes, accessory. Seasons: spring, summer, fall, winter, all. Occasions: casual, formal, sport, business, party." },
          {
            inlineData: {
              mimeType,
              data
            }
          }
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING, enum: ["top", "bottom", "outerwear", "shoes", "accessory"] },
          color: { type: Type.STRING },
          season: { type: Type.STRING, enum: ["spring", "summer", "fall", "winter", "all"] },
          occasion: { type: Type.STRING, enum: ["casual", "formal", "sport", "business", "party"] },
          tags: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ["category", "color", "season", "occasion", "tags"]
      }
    }
  });

  return JSON.parse(response.text || '{}');
}

export interface BulkWardrobeItem extends WardrobeItemMetadata {
  name: string;
  boundingBox: {
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
  };
}

export async function analyzeBulkClothingImage(base64Image: string): Promise<BulkWardrobeItem[]> {
  const model = "gemini-3-flash-preview";
  
  const mimeTypeMatch = base64Image.match(/^data:(image\/[a-zA-Z+]+);base64,/);
  const mimeType = mimeTypeMatch ? mimeTypeMatch[1] : "image/jpeg";
  const data = base64Image.split(',')[1] || base64Image;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: "Analyze this image containing multiple clothing items. For each distinct clothing item you see, provide its metadata and its normalized bounding box [ymin, xmin, ymax, xmax] where values are 0-1000. Categories: top, bottom, outerwear, shoes, accessory. Seasons: spring, summer, fall, winter, all. Occasions: casual, formal, sport, business, party." },
          {
            inlineData: {
              mimeType,
              data
            }
          }
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: "A descriptive name for the item, e.g., 'Blue Denim Jeans'" },
            category: { type: Type.STRING, enum: ["top", "bottom", "outerwear", "shoes", "accessory"] },
            color: { type: Type.STRING },
            season: { type: Type.STRING, enum: ["spring", "summer", "fall", "winter", "all"] },
            occasion: { type: Type.STRING, enum: ["casual", "formal", "sport", "business", "party"] },
            tags: { type: Type.ARRAY, items: { type: Type.STRING } },
            boundingBox: {
              type: Type.OBJECT,
              properties: {
                ymin: { type: Type.NUMBER },
                xmin: { type: Type.NUMBER },
                ymax: { type: Type.NUMBER },
                xmax: { type: Type.NUMBER }
              },
              required: ["ymin", "xmin", "ymax", "xmax"]
            }
          },
          required: ["name", "category", "color", "season", "occasion", "tags", "boundingBox"]
        }
      }
    }
  });

  return JSON.parse(response.text || '[]');
}

export interface OutfitSuggestion {
  itemIds: string[];
  reasoning: string;
  occasion: string;
}

export async function suggestOutfit(
  wardrobe: any[], 
  weather: string, 
  occasion: string, 
  userStyle: string,
  excludedItemIds: string[] = []
): Promise<OutfitSuggestion> {
  const model = "gemini-3-flash-preview";
  
  const wardrobeContext = wardrobe.map(item => ({
    id: item.id,
    category: item.category,
    color: item.color,
    season: item.season,
    occasion: item.occasion,
    tags: item.tags
  }));

  const prompt = `
    Yo! Look at this wardrobe and pick out a cool outfit for today.
    Keep it casual and chill, like "okay, okay, this works".
    
    Weather: ${weather}
    Occasion: ${occasion}
    User Style Preference: ${userStyle}
    
    ${excludedItemIds.length > 0 ? `IMPORTANT: Don't give me the same stuff as these IDs: ${excludedItemIds.join(', ')}. Mix it up!` : ''}
    
    Wardrobe: ${JSON.stringify(wardrobeContext)}
    
    Random Seed: ${Math.random()}
    
    CRITICAL: If you can't find ANY items in the wardrobe that are actually related to the occasion "${occasion}", then return an EMPTY array for itemIds. Don't just pick random stuff that doesn't fit. If it's not there, it's not there.
    
    Return a JSON object with:
    - itemIds: array of IDs from the wardrobe that make up the outfit (EMPTY if nothing fits the occasion).
    - reasoning: a brief explanation of why this outfit works (or why nothing was found).
    - occasion: the occasion this outfit is best for.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          itemIds: { type: Type.ARRAY, items: { type: Type.STRING } },
          reasoning: { type: Type.STRING },
          occasion: { type: Type.STRING }
        },
        required: ["itemIds", "reasoning", "occasion"]
      }
    }
  });

  return JSON.parse(response.text || '{}');
}

export interface StyleGapSuggestion {
  title: string;
  description: string;
  category: string;
  reasoning: string;
}

export async function getStyleGaps(wardrobe: any[]): Promise<StyleGapSuggestion[]> {
  const model = "gemini-3-flash-preview";
  
  const wardrobeContext = wardrobe.map(item => ({
    category: item.category,
    color: item.color,
    season: item.season,
    occasion: item.occasion,
    tags: item.tags
  }));

  const prompt = `
    Analyze this wardrobe and identify 3 key "style gaps" or items that would significantly improve the user's fashion sense and versatility.
    Consider what's missing (e.g., if they have many casual tops but no formal ones, or if they lack a versatile pair of shoes).
    
    Wardrobe Data: ${JSON.stringify(wardrobeContext)}
    
    Random Seed: ${Math.random()} (Please provide a different set of suggestions than before if possible).
    
    Return a JSON array of 3 objects, each with:
    - title: A short, catchy name for the item (e.g., "The Classic Navy Blazer").
    - description: A clear description of the item.
    - category: The category it belongs to (top, bottom, outerwear, shoes, accessory).
    - reasoning: 1-2 lines explaining why this specific item would improve their wardrobe.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            category: { type: Type.STRING },
            reasoning: { type: Type.STRING }
          },
          required: ["title", "description", "category", "reasoning"]
        }
      }
    }
  });

  return JSON.parse(response.text || '[]');
}

export async function generateReferenceImage(itemDescription: string): Promise<string> {
  const model = "gemini-2.5-flash-image";
  
  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        text: `A high-quality, professional fashion product photograph of ${itemDescription}. Studio lighting, clean white background, minimalist aesthetic.`,
      },
    ],
    config: {
      imageConfig: {
        aspectRatio: "1:1",
      },
    },
  });

  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }
  
  return "";
}

export async function chatWithStylist(messages: { role: 'user' | 'assistant', content: string }[], wardrobe: any[]) {
  const model = "gemini-3-flash-preview";
  
  const wardrobeSummary = wardrobe.map(item => 
    `${item.category}: ${item.color} ${item.name || ''} (${item.tags.join(', ')})`
  ).join('\n');

  const systemInstruction = `You are a professional personal fashion stylist. 
  You have access to the user's wardrobe:
  ${wardrobeSummary}
  
  Your goal is to provide fashion advice, suggest outfits from their wardrobe, or suggest what they might need to add.
  Keep your responses concise, stylish, and encouraging. Use emojis where appropriate. 
  If they ask for an outfit, try to use items from their wardrobe.`;

  const response = await ai.models.generateContent({
    model,
    contents: messages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    })),
    config: {
      systemInstruction
    }
  });

  return response.text || "I'm not sure how to respond to that. Let's talk about your style!";
}
