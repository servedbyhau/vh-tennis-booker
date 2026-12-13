import type { Meta, StoryObj } from "@storybook/react-vite";
import { Switch } from "./Switch";

const meta = {
  title: "Choices/Switch",
  component: Switch,
  args: { children: "Tự đặt lúc 06:00" },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};
export const On: Story = { args: { defaultSelected: true } };
export const WithDescription: Story = {
  args: { defaultSelected: true, description: "Máy tính tự thức dậy lúc 05:45" },
};
export const Disabled: Story = { args: { isDisabled: true, defaultSelected: true } };
export const WordsInTheRow: Story = {
  args: { children: undefined, "aria-label": "Thông báo Windows" },
};
