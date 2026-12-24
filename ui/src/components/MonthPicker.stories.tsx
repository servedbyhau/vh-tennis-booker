import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { addMonths, thisMonth } from "../months";
import { MonthPicker } from "./MonthPicker";

const meta = {
  title: "Choices/MonthPicker",
  component: MonthPicker,
  args: { month: thisMonth(), onMonth: () => {} },
  render: function Render(args) {
    const [month, setMonth] = useState(args.month);
    return <MonthPicker {...args} month={month} onMonth={setMonth} />;
  },
} satisfies Meta<typeof MonthPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ThisMonth: Story = {};
export const MonthBefore: Story = { args: { month: addMonths(thisMonth(), -1) } };
export const NextBookingNextMonth: Story = { args: { latest: addMonths(thisMonth(), 1) } };
export const FirstMonthKept: Story = { args: { month: addMonths(thisMonth(), -12) } };
