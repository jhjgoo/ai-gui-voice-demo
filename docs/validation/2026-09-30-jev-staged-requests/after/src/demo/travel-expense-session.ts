import { z } from 'zod'
import { formSessionSchema, type FormSession } from './maycur-form-session.js'

export type TravelExpenseSession = FormSession & {
  travel?: {
    itineraries: Array<{ departure: string; destination: string; startsOn: string }>
    paymentAccount: string
    linkedRequest: string
    loanOffset?: number
  }
}

export const travelExpenseSessionSchema = formSessionSchema.extend({
  travel: z.object({
    itineraries: z.array(z.object({ departure: z.string().min(1), destination: z.string().min(1), startsOn: z.string().min(1) })),
    paymentAccount: z.string().min(1),
    linkedRequest: z.string().min(1),
    loanOffset: z.number().nonnegative().optional(),
  }).optional(),
})
